import json
from unittest.mock import MagicMock

import psycopg
import pytest
from psycopg.types.json import Jsonb
from test_listing_moderation import ADMIN, OTHER, SELLER, database, sql, login, create_listing, moderate
from app import moderation_agent


def pending(sql):
    return sql.execute('select public.agent_pending_listings(10)').fetchall()


def agent(sql):
    sql.execute('reset role')
    sql.execute('set local role listing_agent')


def apply(sql, snapshot, decision='approve', confidence=.99):
    return sql.execute('select public.apply_listing_agent_review(%s,%s,%s::numeric,%s,%s)', [Jsonb(snapshot), decision, confidence, 'Text and photo reviewed', 'test-model']).fetchone()[0]


def test_agent_approves_clear_listing_and_records_audit(sql):
    login(sql)
    listing = create_listing(sql)
    agent(sql)
    snapshot = pending(sql)[0][0]
    assert snapshot['id'] == listing
    assert apply(sql, snapshot) is True
    assert pending(sql) == []
    login(sql, None)
    assert sql.execute('select id from public.listings').fetchall() == [(listing,)]
    login(sql, ADMIN)
    assert sql.execute('select actor_id, source, action from public.listing_moderation_events').fetchall() == [(None, 'agent', 'approve')]


@pytest.mark.parametrize('decision,score', [('needs_review', 1), ('approve', .9499), ('approve', 0), ('approve', .95)])
def test_uncertain_results_stay_pending_but_boundary_can_approve(sql, decision, score):
    login(sql)
    listing = create_listing(sql)
    agent(sql)
    snapshot = pending(sql)[0][0]
    assert apply(sql, snapshot, decision, score)
    assert not apply(sql, snapshot, decision, score)
    login(sql, ADMIN)
    expected = 'approved' if decision == 'approve' and score >= .95 else 'pending'
    assert sql.execute('select moderation_status from public.listings where id=%s', [listing]).fetchone() == (expected,)
    if expected == 'pending':
        moderate(sql, listing)


@pytest.mark.parametrize('identity', [None, SELLER, OTHER, ADMIN])
def test_browser_roles_cannot_run_agent_even_if_admin(sql, identity):
    login(sql, identity)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        pending(sql)


@pytest.mark.parametrize('change', ['edit', 'delete', 'human', 'ban'])
def test_agent_cannot_publish_stale_or_ineligible_listing(sql, change):
    login(sql)
    listing = create_listing(sql)
    agent(sql)
    snapshot = pending(sql)[0][0]
    sql.execute('reset role')
    if change == 'edit':
        sql.execute("update public.listings set name='Changed item' where id=%s", [listing])
    elif change == 'delete':
        sql.execute('delete from public.listings where id=%s', [listing])
    elif change == 'ban':
        sql.execute("update auth.users set banned_until='infinity' where id=%s", [SELLER])
    else:
        login(sql, ADMIN)
        moderate(sql, listing, 'reject')
    agent(sql)
    assert apply(sql, snapshot) is False


@pytest.mark.parametrize('decision,score', [('reject', .99), (None, .99), ('approve', -1), ('approve', 1.1), ('approve', None)])
def test_agent_rejects_malformed_decisions(sql, decision, score):
    login(sql)
    create_listing(sql)
    agent(sql)
    snapshot = pending(sql)[0][0]
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        apply(sql, snapshot, decision, score)


@pytest.mark.parametrize('limit', [0, 51, None])
def test_queue_batch_limits(sql, limit):
    agent(sql)
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        sql.execute('select public.agent_pending_listings(%s)', [limit])


def test_human_queue_receives_agent_explanation(sql):
    login(sql)
    listing = create_listing(sql)
    agent(sql)
    snapshot = pending(sql)[0][0]
    apply(sql, snapshot, 'needs_review', .5)
    login(sql, ADMIN)
    assert sql.execute('select agent_review_reason from public.listings where id=%s', [listing]).fetchone() == ('Text and photo reviewed',)


@pytest.mark.parametrize('operation', ['delete', 'update', 'reinsert'])
def test_referenced_photos_cannot_be_replaced_after_review(sql, operation):
    path = SELLER + '/photo.png'
    login(sql)
    sql.execute('insert into storage.objects(bucket_id,name) values(%s,%s)', ['listing-images', path])
    listing = sql.execute("insert into public.listings(seller_id,name,price,category,image_path) values(%s,'Book',12,'Textbooks',%s) returning id", [SELLER, path]).fetchone()[0]
    agent(sql)
    apply(sql, pending(sql)[0][0])
    login(sql)
    statement = {'delete': 'delete from storage.objects where name=%s',
                 'update': "update storage.objects set name=name where name=%s",
                 'reinsert': "insert into storage.objects(bucket_id,name) values('listing-images',%s)"}[operation]
    if operation == 'reinsert':
        with sql.transaction(force_rollback=True):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                sql.execute(statement, [path])
    else:
        assert sql.execute(statement + ' returning name', [path]).fetchall() == []
    # Normal owner deletion still permits subsequent photo cleanup.
    sql.execute('delete from public.listings where id=%s', [listing])
    assert sql.execute('delete from storage.objects where name=%s returning name', [path]).fetchall() == [(path,)]


def test_students_cannot_reference_another_accounts_photo(sql):
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute("insert into public.listings(seller_id,name,price,category,image_path) values(%s,'Book',12,'Textbooks',%s)", [OTHER, SELLER + '/photo.png'])


@pytest.mark.parametrize('outcome', ['approve', 'uncertain', 'provider_error'])
def test_real_openrouter_worker_database_roundtrip_and_connection_cleanup(database, monkeypatch, outcome):
    monkeypatch.setenv('OPENROUTER_API_KEY', 'synthetic-key')
    monkeypatch.delenv('MODERATION_MODEL', raising=False)
    connections = []
    def connect():
        connection = psycopg.connect(**database.info.get_parameters())
        connections.append(connection)
        return connection
    monkeypatch.setattr(moderation_agent, 'get_connection', connect)
    verdict = {'decision': 'approve', 'confidence': .99 if outcome == 'approve' else .5, 'reason': 'Ordinary textbook'}
    payload = {'choices': [{'finish_reason': 'stop', 'message': {'role': 'assistant', 'content': json.dumps(verdict)}}]}
    if outcome == 'provider_error':
        payload = {'error': {'message': 'Provider unavailable'}}
    response = MagicMock()
    response.__enter__.return_value = response
    response.read.return_value = json.dumps(payload).encode()
    provider = MagicMock(return_value=response)
    monkeypatch.setattr(moderation_agent, 'urlopen', provider)
    listing = database.execute("insert into public.listings(seller_id,name,price,category) values(%s,'Calculus book',12,'Textbooks') returning id", [SELLER]).fetchone()[0]
    try:
        assert moderation_agent.run_batch() >= 1
        expected_status = 'approved' if outcome == 'approve' else 'pending'
        expected_outcome = 'approve' if outcome == 'approve' else 'needs_review'
        assert database.execute('select moderation_status from public.listings where id=%s', [listing]).fetchone() == (expected_status,)
        assert database.execute('select outcome, model from public.listing_agent_reviews where listing_id=%s', [listing]).fetchone() == (expected_outcome, 'google/gemini-2.5-flash-lite')
        assert provider.call_args.args[0].full_url == 'https://openrouter.ai/api/v1/chat/completions'
        assert all(connection.closed for connection in connections)
    finally:
        database.execute('delete from public.listing_agent_reviews where listing_id in (%s,-1)', [listing])
        database.execute('delete from public.listing_moderation_events where listing_id in (%s,-1)', [listing])
        database.execute('delete from public.listings where id=%s', [listing])
        database.execute("update public.listings set moderation_status='pending', agent_review_reason=null where id=-1")
