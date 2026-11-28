import base64
import json
from unittest.mock import MagicMock
from urllib.error import URLError

import pytest

from app import moderation_agent as agent

LISTING = {'id': 1, 'name': 'Calculus book', 'price': 12, 'category': 'Textbooks', 'condition': 'New', 'image_path': None, 'seller_id': 'private-id'}


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setenv('GEMINI_API_KEY', 'synthetic-test-key')
    monkeypatch.setenv('MODERATION_MODEL', 'test-model')
    monkeypatch.setenv('SUPABASE_URL', 'https://project.supabase.co')


def response(payload, content_type='application/json'):
    result = MagicMock()
    result.__enter__.return_value = result
    result.read.return_value = json.dumps(payload).encode()
    result.headers.get_content_type.return_value = content_type
    return result


def provider_result(verdict):
    return {'status': 'completed', 'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(verdict)}]}]}


def verdict(**changes):
    return {'decision': 'approve', 'confidence': .99, 'reason': 'Ordinary textbook', **changes}


def test_reviews_text_without_sending_identity(configured, monkeypatch):
    request = MagicMock(return_value=response(provider_result(verdict())))
    monkeypatch.setattr(agent, 'urlopen', request)
    assert agent.review_listing(LISTING) == verdict()
    payload = json.loads(request.call_args.args[0].data)
    assert 'private-id' not in json.dumps(payload)
    assert 'Calculus book' in json.dumps(payload)
    assert request.call_args.kwargs['timeout'] == 20


@pytest.mark.parametrize('changes', [
    {'decision': 'needs_review'}, {'confidence': .94}, {'confidence': True},
    {'confidence': '1'}, {'confidence': 2}, {'confidence': float('nan')},
    {'reason': ''}, {'reason': 'x' * 501}, {'decision': 'reject'},
])
def test_invalid_or_uncertain_responses_never_auto_approve(configured, monkeypatch, changes):
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(provider_result(verdict(**changes))))
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


@pytest.mark.parametrize('payload', [{}, {'status': 'failed'}, {'status': 'completed', 'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': 'not json'}]}]}, provider_result([])])
def test_bad_provider_responses_fail_closed(configured, monkeypatch, payload):
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(payload))
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


@pytest.mark.parametrize('variable', ['GEMINI_API_KEY', 'MODERATION_MODEL'])
def test_missing_configuration_never_calls_provider(configured, monkeypatch, variable):
    monkeypatch.delenv(variable)
    network = MagicMock()
    monkeypatch.setattr(agent, 'urlopen', network)
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'
    network.assert_not_called()


def test_network_failure_does_not_expose_key(configured, monkeypatch):
    monkeypatch.setattr(agent, 'urlopen', MagicMock(side_effect=URLError('synthetic-test-key')))
    result = agent.review_listing(LISTING)
    assert result['decision'] == 'needs_review'
    assert 'synthetic-test-key' not in result['reason']


def test_photo_is_reviewed_with_text(configured, monkeypatch):
    image = response({}, 'image/png')
    image.read.return_value = b'photo'
    network = MagicMock(side_effect=[image, response(provider_result(verdict()))])
    monkeypatch.setattr(agent, 'urlopen', network)
    assert agent.review_listing({**LISTING, 'image_path': 'seller/photo.png'})['decision'] == 'approve'
    assert network.call_args_list[0].args[0].full_url == 'https://project.supabase.co/storage/v1/object/public/listing-images/seller/photo.png'
    payload = json.loads(network.call_args_list[1].args[0].data)
    assert any(part.get('data') == base64.b64encode(b'photo').decode() for part in payload['input'])


@pytest.mark.parametrize('path', ['https://evil.test/a', '../a', '/a', 'seller/../a', 'seller\\a'])
def test_invalid_photo_paths_fail_closed(configured, monkeypatch, path):
    network = MagicMock()
    monkeypatch.setattr(agent, 'urlopen', network)
    assert agent.review_listing({**LISTING, 'image_path': path})['decision'] == 'needs_review'
    network.assert_not_called()


@pytest.mark.parametrize('kind', ['mime', 'large', 'empty', 'missing-config'])
def test_unreadable_photos_are_never_approved(configured, monkeypatch, kind):
    image = response({}, 'text/html' if kind == 'mime' else 'image/png')
    image.read.return_value = b'' if kind == 'empty' else b'x' * (5 * 1024 * 1024 + 1) if kind == 'large' else b'photo'
    network = MagicMock(return_value=image)
    monkeypatch.setattr(agent, 'urlopen', network)
    if kind == 'missing-config':
        monkeypatch.delenv('SUPABASE_URL')
    assert agent.review_listing({**LISTING, 'image_path': 'seller/photo.png'})['decision'] == 'needs_review'
    assert network.call_count <= 1


def test_runner_commits_each_result_and_closes_connection(configured, monkeypatch):
    connection = MagicMock()
    connection.__enter__.return_value = connection
    connection.execute.return_value.fetchall.return_value = [(LISTING,)]
    connection.execute.return_value.fetchone.return_value = (True,)
    monkeypatch.setattr(agent, 'get_connection', lambda: connection)
    monkeypatch.setattr(agent, 'review_listing', lambda listing: verdict())
    assert agent.run_batch() == 1
    assert connection.execute.call_args_list[-1].args[0].startswith('select public.apply_listing_agent_review')
    connection.__exit__.assert_called_once()


def test_runner_ignores_stale_result(configured, monkeypatch):
    connection = MagicMock()
    connection.__enter__.return_value = connection
    connection.execute.return_value.fetchall.return_value = [(LISTING,)]
    connection.execute.return_value.fetchone.return_value = (False,)
    monkeypatch.setattr(agent, 'get_connection', lambda: connection)
    monkeypatch.setattr(agent, 'review_listing', lambda listing: verdict())
    assert agent.run_batch() == 0


def test_runner_does_not_consume_queue_without_configuration(monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    connection = MagicMock()
    monkeypatch.setattr(agent, 'get_connection', connection)
    with pytest.raises(ValueError, match='Configure'):
        agent.run_batch()
    connection.assert_not_called()
