import io
import json
from urllib.error import HTTPError, URLError

import pytest
from pydantic import BaseModel

from app.api import openrouter

SCHEMA = {
    'type': 'object',
    'properties': {'word': {'type': 'string'}},
    'required': ['word'],
    'additionalProperties': False,
}


class Word(BaseModel):
    word: str


class FakeResponse:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, limit=-1):
        return self.body if limit < 0 else self.body[:limit]


def reply(content, finish_reason='stop', **message):
    return {'choices': [{'finish_reason': finish_reason, 'message': {'role': 'assistant', 'content': content, **message}}]}


@pytest.fixture
def sent(monkeypatch):
    monkeypatch.setenv('OPENROUTER_API_KEY', 'test-key')
    monkeypatch.delenv('OPENROUTER_MODEL', raising=False)
    captured = {}

    def install(body, error=None):
        def fake_urlopen(request, timeout):
            captured['request'] = request
            captured['timeout'] = timeout
            if error:
                raise error
            return FakeResponse(body if isinstance(body, bytes) else json.dumps(body).encode())

        monkeypatch.setattr(openrouter, 'urlopen', fake_urlopen)
        return captured

    return install


def ask(**overrides):
    values = {'system': 'Be brief.', 'content': 'hello', 'schema_name': 'word', 'schema': SCHEMA, 'response_model': Word, 'max_tokens': 100}
    values.update(overrides)
    return openrouter.complete(**values)


def test_is_configured_only_when_an_api_key_is_present(monkeypatch):
    monkeypatch.setenv('OPENROUTER_API_KEY', ' key ')
    assert openrouter.configured() is True
    monkeypatch.setenv('OPENROUTER_API_KEY', '   ')
    assert openrouter.configured() is False
    monkeypatch.delenv('OPENROUTER_API_KEY')
    assert openrouter.configured() is False


def test_sends_a_structured_request_and_returns_the_parsed_model(sent):
    captured = sent(reply('{"word": "hi"}'))
    assert ask() == Word(word='hi')
    request = captured['request']
    assert request.full_url == 'https://openrouter.ai/api/v1/chat/completions'
    assert request.get_method() == 'POST'
    assert request.get_header('Authorization') == 'Bearer test-key'
    assert request.get_header('Content-type') == 'application/json'
    payload = json.loads(request.data)
    assert payload['model'] == 'google/gemini-2.5-flash-lite'
    assert payload['max_tokens'] == 100
    assert payload['temperature'] == 0
    assert payload['provider'] == {'require_parameters': True}
    assert payload['messages'] == [{'role': 'system', 'content': 'Be brief.'}, {'role': 'user', 'content': 'hello'}]
    assert payload['response_format'] == {'type': 'json_schema', 'json_schema': {'name': 'word', 'strict': True, 'schema': SCHEMA}}
    assert captured['timeout'] == 30


def test_the_model_can_be_configured(sent, monkeypatch):
    captured = sent(reply('{"word": "hi"}'))
    monkeypatch.setenv('OPENROUTER_MODEL', ' openai/gpt-4o-mini ')
    ask()
    assert json.loads(captured['request'].data)['model'] == 'openai/gpt-4o-mini'


def test_a_blank_model_setting_uses_the_default(sent, monkeypatch):
    captured = sent(reply('{"word": "hi"}'))
    monkeypatch.setenv('OPENROUTER_MODEL', '  ')
    ask()
    assert json.loads(captured['request'].data)['model'] == 'google/gemini-2.5-flash-lite'


def test_passes_multipart_content_through(sent):
    captured = sent(reply('{"word": "hi"}'))
    parts = [{'type': 'text', 'text': 'look'}, {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,AA=='}}]
    ask(content=parts)
    assert json.loads(captured['request'].data)['messages'][1]['content'] == parts


@pytest.mark.parametrize('body', [
    reply('{"word": "hi"}', finish_reason='length'),
    reply('{"word": "hi"}', refusal='No.'),
    reply('{"word": "hi"}', tool_calls=[{'id': 'x'}]),
    reply('not json'),
    reply('{"other": 1}'),
    reply('{"word": 5}'),
    reply('[1, 2]'),
    reply(None),
    [],
    {'choices': []},
    {'choices': [None]},
    {'choices': [{'finish_reason': 'stop', 'message': 'wrong shape'}]},
    reply(123),
    {'choices': [reply('{"word": "a"}')['choices'][0]] * 2},
    {'error': {'message': 'rate limited'}},
])
def test_returns_nothing_when_the_reply_is_unusable(sent, body):
    sent(body)
    assert ask() is None


def test_reports_provider_failures_without_leaking_details(sent):
    sent(b'', error=URLError('https://openrouter.ai/secret-path'))
    with pytest.raises(openrouter.OpenRouterError) as caught:
        ask()
    assert 'secret-path' not in str(caught.value)


def test_reports_http_errors(sent):
    sent(b'', error=HTTPError('https://openrouter.ai', 500, 'boom', {}, io.BytesIO(b'')))
    with pytest.raises(openrouter.OpenRouterError):
        ask()


def test_reports_timeouts(sent):
    sent(b'', error=TimeoutError())
    with pytest.raises(openrouter.OpenRouterError):
        ask()


def test_reports_a_body_that_is_not_json(sent):
    sent(b'<html>gateway error</html>')
    with pytest.raises(openrouter.OpenRouterError):
        ask()


def test_reports_an_oversized_body(sent):
    sent(b'x' * (1024 * 1024 + 1))
    with pytest.raises(openrouter.OpenRouterError):
        ask()


def test_accepts_a_body_at_the_size_limit(sent):
    padding = ' ' * (1024 * 1024 - len(json.dumps(reply('{"word": "hi"}'))))
    sent((json.dumps(reply('{"word": "hi"}')) + padding).encode())
    assert ask() == Word(word='hi')
