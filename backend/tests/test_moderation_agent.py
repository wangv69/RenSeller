import base64
import json
from unittest.mock import MagicMock
from urllib.error import HTTPError, URLError

import pytest

from app import moderation_agent as agent

LISTING = {'id': 1, 'name': 'Calculus book', 'price': 12, 'category': 'Textbooks', 'condition': 'New', 'image_path': None, 'seller_id': 'private-id'}


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    monkeypatch.setenv('OPENROUTER_API_KEY', 'synthetic-test-key')
    monkeypatch.setenv('MODERATION_MODEL', 'test-model')
    monkeypatch.setenv('SUPABASE_URL', 'https://project.supabase.co')


def response(payload, content_type='application/json'):
    result = MagicMock()
    result.__enter__.return_value = result
    result.read.return_value = json.dumps(payload).encode()
    result.headers.get_content_type.return_value = content_type
    return result


def provider_result(verdict):
    return {'choices': [{'finish_reason': 'stop', 'message': {'role': 'assistant', 'content': json.dumps(verdict)}}]}


def verdict(**changes):
    return {'decision': 'approve', 'confidence': .99, 'reason': 'Ordinary textbook', **changes}


def test_reviews_text_without_sending_identity(configured, monkeypatch):
    request = MagicMock(return_value=response(provider_result(verdict())))
    monkeypatch.setattr(agent, 'urlopen', request)
    description = 'Includes a matching workbook.'
    assert agent.review_listing({**LISTING, 'description': description}) == verdict()
    payload = json.loads(request.call_args.args[0].data)
    assert 'private-id' not in json.dumps(payload)
    assert 'Calculus book' in json.dumps(payload)
    assert json.loads(payload['messages'][1]['content'][0]['text'])['description'] == description
    assert request.call_args.kwargs['timeout'] == 20


def test_openrouter_request_uses_bearer_auth_structured_output_and_bounded_cost(configured, monkeypatch):
    network = MagicMock(return_value=response(provider_result(verdict())))
    monkeypatch.setattr(agent, 'urlopen', network)
    assert agent.review_listing(LISTING) == verdict()
    request = network.call_args.args[0]
    assert request.full_url == 'https://openrouter.ai/api/v1/chat/completions'
    assert request.get_header('Authorization') == 'Bearer synthetic-test-key'
    assert request.get_header('X-goog-api-key') is None
    payload = json.loads(request.data)
    assert payload['model'] == 'test-model'
    assert payload['max_tokens'] == 512
    assert payload['temperature'] == 0
    assert payload['provider']['require_parameters'] is True
    assert payload['response_format']['type'] == 'json_schema'
    assert payload['response_format']['json_schema']['strict'] is True
    assert payload['messages'][0]['role'] == 'system'
    assert payload['messages'][1]['role'] == 'user'


def test_default_model_works_without_a_model_override(configured, monkeypatch):
    monkeypatch.delenv('MODERATION_MODEL')
    network = MagicMock(return_value=response(provider_result(verdict())))
    monkeypatch.setattr(agent, 'urlopen', network)
    assert agent.review_listing(LISTING) == verdict()
    assert json.loads(network.call_args.args[0].data)['model'] == 'google/gemini-2.5-flash-lite'


@pytest.mark.parametrize('score,decision', [(.95, 'approve'), (1, 'approve'), (.949, 'needs_review'), (0, 'needs_review')])
def test_confidence_boundaries_keep_the_existing_approval_gate(configured, monkeypatch, score, decision):
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(provider_result(verdict(confidence=score))))
    result = agent.review_listing(LISTING)
    assert result['decision'] == decision
    assert result['confidence'] == score


@pytest.mark.parametrize('text', [
    json.dumps(verdict(error='Image was not read')),
    '{"decision":"needs_review","decision":"approve","confidence":1,"reason":"Book"}',
])
def test_extra_or_duplicate_verdict_fields_never_auto_approve(configured, monkeypatch, text):
    payload = provider_result(verdict())
    payload['choices'][0]['message']['content'] = text
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(payload))
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


def test_oversized_provider_response_never_auto_approves(configured, monkeypatch):
    result = response(provider_result(verdict()))
    result.read.return_value = json.dumps(provider_result(verdict())).encode().ljust(1024 * 1024 + 1, b' ')
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: result)
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


@pytest.mark.parametrize('changes', [
    {'decision': 'needs_review'}, {'confidence': .94}, {'confidence': True},
    {'confidence': '1'}, {'confidence': 2}, {'confidence': float('nan')},
    {'reason': ''}, {'reason': 'x' * 501}, {'decision': 'reject'},
])
def test_invalid_or_uncertain_responses_never_auto_approve(configured, monkeypatch, changes):
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(provider_result(verdict(**changes))))
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


@pytest.mark.parametrize('payload', [{}, {'error': {'message': 'Provider failed'}}, {'choices': [{'finish_reason': 'stop', 'message': {'role': 'assistant', 'content': 'not json'}}]}, provider_result([])])
def test_bad_provider_responses_fail_closed(configured, monkeypatch, payload):
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(payload))
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


@pytest.mark.parametrize('variable', ['OPENROUTER_API_KEY'])
def test_missing_configuration_never_calls_provider(configured, monkeypatch, variable):
    monkeypatch.delenv(variable)
    network = MagicMock()
    monkeypatch.setattr(agent, 'urlopen', network)
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'
    network.assert_not_called()


@pytest.mark.parametrize('variable', ['OPENROUTER_API_KEY', 'MODERATION_MODEL'])
@pytest.mark.parametrize('value', ['', '   '])
def test_blank_configuration_never_calls_provider(configured, monkeypatch, variable, value):
    monkeypatch.setenv(variable, value)
    network = MagicMock()
    monkeypatch.setattr(agent, 'urlopen', network)
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'
    network.assert_not_called()


def test_model_too_long_for_the_audit_record_never_calls_provider_or_database(configured, monkeypatch):
    monkeypatch.setenv('MODERATION_MODEL', 'x' * 201)
    network, connection = MagicMock(), MagicMock()
    monkeypatch.setattr(agent, 'urlopen', network)
    monkeypatch.setattr(agent, 'get_connection', connection)
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'
    with pytest.raises(ValueError, match='Configure'):
        agent.run_batch()
    network.assert_not_called()
    connection.assert_not_called()


def test_runner_uses_the_default_model_in_the_audit_record(configured, monkeypatch):
    monkeypatch.delenv('MODERATION_MODEL')
    connection = MagicMock()
    connection.__enter__.return_value = connection
    connection.execute.return_value.fetchall.return_value = [(LISTING,)]
    connection.execute.return_value.fetchone.return_value = (True,)
    monkeypatch.setattr(agent, 'get_connection', lambda: connection)
    monkeypatch.setattr(agent, 'review_listing', lambda listing: verdict())
    assert agent.run_batch() == 1
    assert connection.execute.call_args_list[-1].args[1][-1] == 'google/gemini-2.5-flash-lite'


@pytest.mark.parametrize('finish_reason', ['length', 'content_filter', 'tool_calls', 'error', None])
def test_incomplete_or_filtered_completions_never_auto_approve(configured, monkeypatch, finish_reason):
    payload = provider_result(verdict())
    payload['choices'][0]['finish_reason'] = finish_reason
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(payload))
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


@pytest.mark.parametrize('message_change', [{'refusal': 'Cannot review'}, {'tool_calls': [{'id': 'fake'}]}, {'content': None}, {'role': 'user'}])
def test_refusal_tools_and_invalid_messages_never_auto_approve(configured, monkeypatch, message_change):
    payload = provider_result(verdict())
    payload['choices'][0]['message'].update(message_change)
    monkeypatch.setattr(agent, 'urlopen', lambda *a, **k: response(payload))
    assert agent.review_listing(LISTING)['decision'] == 'needs_review'


@pytest.mark.parametrize('status', [401, 402, 429, 500])
def test_provider_http_errors_leave_manual_review_without_retrying_or_leaking_keys(configured, monkeypatch, status):
    network = MagicMock(side_effect=HTTPError('https://openrouter.ai/api/v1/chat/completions', status, 'synthetic-test-key', {}, None))
    monkeypatch.setattr(agent, 'urlopen', network)
    result = agent.review_listing(LISTING)
    assert result['decision'] == 'needs_review'
    assert 'synthetic-test-key' not in result['reason']
    network.assert_called_once()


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
    assert {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + base64.b64encode(b'photo').decode()}} in payload['messages'][1]['content']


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
    monkeypatch.delenv('OPENROUTER_API_KEY', raising=False)
    connection = MagicMock()
    monkeypatch.setattr(agent, 'get_connection', connection)
    with pytest.raises(ValueError, match='Configure'):
        agent.run_batch()
    connection.assert_not_called()
