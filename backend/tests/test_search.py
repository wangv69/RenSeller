from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import main
from app.api import auth, openrouter, search

URL = '/search/interpret'


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('OPENROUTER_API_KEY', 'test-key')
    main.app.dependency_overrides[auth.get_current_user] = lambda: {'sub': 'student-id', 'email': 'student@rpi.edu'}
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def fake_model(monkeypatch, parsed=None, error=None):
    complete = MagicMock(return_value=parsed)
    if error:
        complete.side_effect = error
    monkeypatch.setattr(openrouter, 'complete', complete)
    return complete


def test_requires_authentication():
    response = TestClient(main.app).post(URL, json={'query': 'desk lamp'})
    assert response.status_code == 401


def test_returns_structured_filters(client, monkeypatch):
    filters = search.SearchFilters(keywords='desk lamp', categories=['Electronics', 'Furniture'], condition='Good condition', max_price=20)
    complete = fake_model(monkeypatch, filters)
    response = client.post(URL, json={'query': '  cheap desk lamp for my dorm under $20  '})
    assert response.status_code == 200
    assert response.json() == {'keywords': 'desk lamp', 'categories': ['Electronics', 'Furniture'], 'condition': 'Good condition', 'max_price': 20.0}
    kwargs = complete.call_args.kwargs
    assert kwargs['response_model'] is search.SearchFilters
    assert kwargs['schema_name'] == 'search_filters'
    assert kwargs['schema'] == search.FILTERS_SCHEMA
    # The student's text travels only as user content, never inside the system prompt.
    assert kwargs['content'] == 'cheap desk lamp for my dorm under $20'
    assert 'cheap desk lamp' not in kwargs['system']


def test_optional_filters_may_be_empty(client, monkeypatch):
    fake_model(monkeypatch, search.SearchFilters(keywords='calculus', categories=[], condition=None, max_price=None))
    assert client.post(URL, json={'query': 'calculus'}).json() == {'keywords': 'calculus', 'categories': [], 'condition': None, 'max_price': None}


@pytest.mark.parametrize('query', ['', '   ', 'a' * 201])
def test_rejects_invalid_queries_without_calling_the_model(client, monkeypatch, query):
    complete = fake_model(monkeypatch, search.SearchFilters(keywords='x'))
    assert client.post(URL, json={'query': query}).status_code == 422
    complete.assert_not_called()


def test_rejects_missing_query(client):
    assert client.post(URL, json={}).status_code == 422


def test_accepts_a_query_at_the_length_limit(client, monkeypatch):
    fake_model(monkeypatch, search.SearchFilters(keywords='x'))
    assert client.post(URL, json={'query': 'a' * 200}).status_code == 200


def test_falls_back_to_plain_keywords_when_the_model_gives_no_filters(client, monkeypatch):
    fake_model(monkeypatch, None)
    response = client.post(URL, json={'query': 'mini fridge'})
    assert response.status_code == 200
    assert response.json() == {'keywords': 'mini fridge', 'categories': [], 'condition': None, 'max_price': None}


def test_reports_unavailable_without_leaking_provider_details(client, monkeypatch):
    fake_model(monkeypatch, error=openrouter.OpenRouterError('boom'))
    response = client.post(URL, json={'query': 'lamp'})
    assert response.status_code == 502
    assert response.json() == {'detail': 'Smart search is unavailable'}


def test_reports_not_configured_when_the_api_key_is_missing(client, monkeypatch):
    monkeypatch.delenv('OPENROUTER_API_KEY')
    complete = fake_model(monkeypatch, search.SearchFilters(keywords='x'))
    response = client.post(URL, json={'query': 'lamp'})
    assert response.status_code == 503
    assert response.json() == {'detail': 'Smart search is not configured'}
    complete.assert_not_called()


@pytest.mark.parametrize('values', [
    {'keywords': 'x', 'categories': ['Weapons']},
    {'keywords': 'x', 'condition': 'Mint'},
    {'keywords': 'x', 'max_price': -1},
])
def test_filters_reject_values_the_app_does_not_support(values):
    with pytest.raises(ValidationError):
        search.SearchFilters(**values)


def test_filters_schema_lists_exactly_the_supported_values():
    properties = search.FILTERS_SCHEMA['properties']
    assert properties['categories']['items']['enum'] == ['Textbooks', 'Electronics', 'Furniture', 'Clothing', 'Tickets']
    assert properties['condition']['enum'] == ['New', 'Like new', 'Good condition', 'Fair', None]
    assert search.FILTERS_SCHEMA['additionalProperties'] is False
    assert set(search.FILTERS_SCHEMA['required']) == set(properties)
