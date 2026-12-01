import base64
import json
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock

import anthropic
import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from app.api import auth, photo_draft

URL = '/listings/photo-draft'
PNG = b'\x89PNG\r\n\x1a\n' + b'synthetic test bytes'
JPEG = b'\xff\xd8\xffsynthetic'
WEBP = b'RIFF\x0c\0\0\0WEBPsynthetic'
MAX_SIZE = 5 * 1024 * 1024
SUGGESTION = {
    'title': 'Black desk lamp',
    'description': 'Black desk lamp with an adjustable arm.',
    'category': 'Furniture',
    'condition': None,
    'item_type': 'desk lamp',
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('OPENROUTER_API_KEY', 'server-test-key')
    monkeypatch.delenv('OPENROUTER_VISION_MODEL', raising=False)
    monkeypatch.delenv('ANTHROPIC_API_KEY', raising=False)
    main.app.dependency_overrides[auth.get_current_user] = lambda: {'sub': 'test-user'}
    try:
        with TestClient(main.app) as test_client:
            yield test_client
    finally:
        main.app.dependency_overrides.pop(auth.get_current_user)


def post(client, photo=PNG, media_type='image/png'):
    return client.post(URL, content=photo, headers={'Content-Type': media_type})


def openrouter(monkeypatch, content=None, *, status=200, payload=None):
    response = httpx.Response(
        status,
        request=httpx.Request('POST', 'https://openrouter.ai/api/v1/chat/completions'),
        json=payload if payload is not None else {'choices': [{'message': {'content': content}}]},
    )
    mock = Mock(return_value=response)
    monkeypatch.setattr(httpx, 'post', mock)
    return mock


def test_photo_draft_requires_authentication():
    assert post(TestClient(main.app)).status_code == 401


@pytest.mark.parametrize(('photo', 'media_type'), [(PNG, 'image/png'), (JPEG, 'image/jpeg'), (WEBP, 'image/webp')])
def test_openrouter_receives_photo_and_returns_structured_draft(client, monkeypatch, photo, media_type):
    provider = openrouter(monkeypatch, json.dumps(SUGGESTION))
    response = post(client, photo, media_type)
    assert response.status_code == 200
    assert response.json() == SUGGESTION
    args = provider.call_args
    assert args.args == ('https://openrouter.ai/api/v1/chat/completions',)
    assert args.kwargs['headers']['Authorization'] == 'Bearer server-test-key'
    body = args.kwargs['json']
    assert body['model'] == 'google/gemini-3-flash-preview'
    assert body['messages'][-1]['content'][-1]['image_url']['url'] == (
        f'data:{media_type};base64,{base64.b64encode(photo).decode()}'
    )
    assert body['response_format']['type'] == 'json_schema'


def test_custom_openrouter_model_and_uncertain_photo(client, monkeypatch):
    monkeypatch.setenv('OPENROUTER_VISION_MODEL', 'test/vision')
    provider = openrouter(monkeypatch, json.dumps(dict.fromkeys(SUGGESTION)))
    assert post(client).json() == dict.fromkeys(SUGGESTION)
    assert provider.call_args.kwargs['json']['model'] == 'test/vision'


@pytest.mark.parametrize(('description', 'status'), [('x' * 1000, 200), ('x' * 1001, 502)])
def test_photo_description_length_boundary(client, monkeypatch, description, status):
    openrouter(monkeypatch, json.dumps({**SUGGESTION, 'description': description}))
    response = post(client)
    assert response.status_code == status
    if status == 200:
        assert response.json()['description'] == description


@pytest.mark.parametrize(('photo', 'media_type', 'status'), [
    (b'', 'image/png', 422),
    (b'text masquerading as a photo', 'image/png', 422),
    (PNG, 'image/jpeg', 422),
    (WEBP[:9], 'image/webp', 422),
    (PNG, 'image/heic', 415),
    (PNG + b'a' * MAX_SIZE, 'image/png', 413),
])
def test_invalid_photos_never_reach_provider(client, monkeypatch, photo, media_type, status):
    provider = openrouter(monkeypatch)
    assert post(client, photo, media_type).status_code == status
    provider.assert_not_called()


def test_chunked_upload_size_limit(client, monkeypatch):
    provider = openrouter(monkeypatch)
    response = client.post(URL, content=iter([PNG, b'a' * MAX_SIZE]), headers={'Content-Type': 'image/png'})
    assert response.status_code == 413
    provider.assert_not_called()


def test_photo_size_boundary(client, monkeypatch):
    openrouter(monkeypatch, json.dumps(SUGGESTION))
    assert post(client, PNG.ljust(MAX_SIZE, b'x')).status_code == 200


@pytest.mark.parametrize(('status', 'payload'), [
    (429, {'error': 'private provider details'}),
    (200, {'choices': []}),
    (200, {'choices': [None]}),
    (200, {'choices': [{'message': {'content': 'unstructured text'}}]}),
    (200, {'choices': [{'message': {'content': '{"title":"Lamp","category":"Unknown","condition":null,"item_type":"lamp"}'}}]}),
])
def test_provider_failures_are_safe_to_retry(client, monkeypatch, status, payload):
    openrouter(monkeypatch, status=status, payload=payload)
    response = post(client)
    assert response.status_code == 502
    assert response.json() == {'detail': 'Photo suggestions are unavailable'}


def test_without_provider_key_manual_listing_is_available(client, monkeypatch):
    monkeypatch.delenv('OPENROUTER_API_KEY')
    provider = openrouter(monkeypatch)
    assert post(client).status_code == 503
    provider.assert_not_called()


@pytest.mark.parametrize(('failure', 'model'), [(None, None), (None, 'claude-test-vision'), ('refusal', None), ('network', None)])
def test_anthropic_supports_photo_drafts_when_openrouter_is_unset(client, monkeypatch, failure, model):
    monkeypatch.delenv('OPENROUTER_API_KEY')
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'test-claude-key')
    if model:
        monkeypatch.setenv('ANTHROPIC_MODEL', model)
    else:
        monkeypatch.delenv('ANTHROPIC_MODEL', raising=False)
    parse = Mock(return_value=SimpleNamespace(parsed_output=None))
    if failure == 'network':
        parse.side_effect = anthropic.APIConnectionError(request=httpx.Request('POST', 'https://api.anthropic.com'))
    elif failure is None:
        parse.side_effect = lambda **kwargs: SimpleNamespace(parsed_output=kwargs['output_format'](**SUGGESTION))
    claude = MagicMock()
    claude.__enter__.return_value.messages.parse = parse
    factory = Mock(return_value=claude)
    monkeypatch.setattr(photo_draft.anthropic, 'Anthropic', factory)
    response = post(client)
    factory.assert_called_once_with(timeout=25, max_retries=0)
    if failure:
        assert response.status_code == 502
    else:
        assert response.json() == SUGGESTION
        assert parse.call_args.kwargs['model'] == (model or 'claude-opus-5-5')
        assert parse.call_args.kwargs['messages'][0]['content'][0]['source']['media_type'] == 'image/png'
