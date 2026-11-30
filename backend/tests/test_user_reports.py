"""Real permissions, report decisions and stale-token bans; synthetic accounts only."""
import psycopg
import pytest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from test_listing_moderation import ADMIN, OTHER, SELLER, database, sql, login, create_listing, moderate


def report(sql, target=SELLER, reason='Seller harassment during pickup'):
    return sql.execute('select public.report_user(%s, %s)', [target, reason]).fetchone()[0]


def review(sql, report_id, decision='strike', reason='Evidence reviewed'):
    return sql.execute('select public.review_user_report(%s, %s, %s)', [report_id, decision, reason]).fetchone()


def standing(sql, target=SELLER):
    return sql.execute('select strikes, banned from public.get_account_standing(%s)', [target]).fetchone()


def test_reports_are_private_and_only_admin_decisions_count(sql):
    login(sql, OTHER)
    report_id = report(sql)
    assert standing(sql) == (0, False)
    assert sql.execute('select id from public.user_reports').fetchall() == [(report_id,)]
    login(sql, SELLER)
    assert sql.execute('select id from public.user_reports').fetchall() == []
    login(sql, ADMIN)
    assert sql.execute('select reason from public.list_user_reports(0)').fetchall() == [('Seller harassment during pickup',)]
    review(sql, report_id)
    assert standing(sql) == (1, False)
    assert sql.execute('select reviewer_id::text, review_reason, status from public.user_reports').fetchone() == (ADMIN, 'Evidence reviewed', 'strike')


def test_three_upheld_reports_ban_account_even_with_old_jwt(sql):
    login(sql, SELLER)
    listing = create_listing(sql)
    login(sql, ADMIN)
    moderate(sql, listing)
    for count in range(1, 4):
        login(sql, OTHER)
        report_id = report(sql)
        login(sql, ADMIN)
        review(sql, report_id)
        assert standing(sql) == (count, count == 3)
    login(sql, SELLER)
    assert standing(sql) == (3, True)
    with sql.transaction(force_rollback=True):
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            create_listing(sql)
    login(sql, None)
    assert sql.execute('select id from public.listings where id=%s', [listing]).fetchall() == []
    sql.execute('reset role')
    assert sql.execute('select banned_until > now() from auth.users where id=%s', [SELLER]).fetchone() == (True,)
    assert sql.execute('select isfinite(banned_until) from auth.users where id=%s', [SELLER]).fetchone() == (True,)


def test_dismissal_does_not_add_strikes_and_repeat_decision_is_rejected(sql):
    login(sql, OTHER)
    report_id = report(sql)
    login(sql, ADMIN)
    review(sql, report_id, 'dismiss')
    assert standing(sql) == (0, False)
    with pytest.raises(psycopg.errors.SerializationFailure):
        review(sql, report_id)


@pytest.mark.parametrize('identity', [None, SELLER, OTHER])
def test_non_admins_cannot_review_or_list_reports_even_with_forged_claims(sql, identity):
    login(sql, OTHER)
    report_id = report(sql)
    login(sql, identity, app_metadata={'group': 'admin'})
    for statement, parameters in [('select public.review_user_report(%s, %s, %s)', [report_id, 'strike', 'Forged']), ('select * from public.list_user_reports(0)', [])]:
        with sql.transaction(force_rollback=True):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                sql.execute(statement, parameters)


@pytest.mark.parametrize('reason', [None, '', '  ', 'x' * 1001])
def test_invalid_reports_are_rejected(sql, reason):
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        report(sql, reason=reason)


@pytest.mark.parametrize('reason', ['x', 'x' * 1000])
def test_report_reason_boundaries(sql, reason):
    login(sql, OTHER)
    assert report(sql, reason=reason) > 0


@pytest.mark.parametrize('target', [None, OTHER, '00000000-0000-0000-0000-000000000099'])
def test_invalid_target_is_rejected(sql, target):
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        report(sql, target=target)


def test_only_one_pending_report_per_pair(sql):
    login(sql, OTHER)
    report(sql)
    with pytest.raises(psycopg.errors.UniqueViolation):
        report(sql)


@pytest.mark.parametrize('assignment', ['email_confirmed_at=null', 'deleted_at=now()', "banned_until='infinity'", "email='outsider@example.com'"])
def test_ineligible_reporter_cannot_use_stale_claims(sql, assignment):
    sql.execute(f'update auth.users set {assignment} where id=%s', [OTHER])
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        report(sql)


@pytest.mark.parametrize('decision,reason', [('approve', 'Reason'), (None, 'Reason'), ('strike', None), ('strike', ''), ('strike', 'x' * 501)])
def test_invalid_admin_decisions(sql, decision, reason):
    login(sql, OTHER)
    report_id = report(sql)
    login(sql, ADMIN)
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        review(sql, report_id, decision, reason)


def test_admin_cannot_review_own_report_or_report_against_themselves(sql):
    login(sql, ADMIN)
    own_report = report(sql)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        review(sql, own_report)


@pytest.mark.parametrize('statement', [
    'update public.user_reports set status=\'strike\'',
    'delete from public.user_reports',
    "insert into public.user_reports (reporter_id,target_id,reason) values ('" + OTHER + "','" + SELLER + "','Forged')",
])
def test_reports_cannot_be_written_directly(sql, statement):
    login(sql, ADMIN)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute(statement)


def test_standing_requires_authenticated_viewer_and_existing_target(sql):
    login(sql, None)
    with sql.transaction(force_rollback=True):
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            standing(sql)
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        standing(sql, '00000000-0000-0000-0000-000000000099')


def test_missing_report_and_invalid_page_are_rejected(sql):
    login(sql, ADMIN)
    with sql.transaction(force_rollback=True):
        with pytest.raises(psycopg.errors.NoDataFound):
            review(sql, 999999)
    with pytest.raises(psycopg.errors.InvalidParameterValue):
        sql.execute('select * from public.list_user_reports(-1)')


def test_banned_users_cannot_send_messages_with_stale_jwt(sql):
    sql.execute("update auth.users set banned_until='infinity' where id=%s", [SELLER])
    login(sql)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute('insert into public.direct_messages(sender_id,recipient_id,body) values(%s,%s,%s)', [SELLER, OTHER, 'Stale JWT'])


def test_banned_users_cannot_purchase_through_security_definer_rpc(sql):
    sql.execute('''create function public.synthetic_purchase() returns void language sql security definer
        set search_path = '' as $$ insert into public.marketplace_transactions(buyer_id) values(auth.uid()); $$''')
    sql.execute("update auth.users set banned_until='infinity' where id=%s", [SELLER])
    login(sql)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute('select public.synthetic_purchase()')


def test_concurrent_reviews_do_not_lose_the_third_strike(database):
    fourth = '00000000-0000-0000-0000-000000000004'
    ids = []
    try:
        database.execute("insert into auth.users(id,email) values(%s,'fourth@rpi.edu')", [fourth])
        for _ in range(2):
            ids.append(database.execute("insert into public.user_reports(reporter_id,target_id,reason,status,reviewer_id,review_reason,reviewed_at) values(%s,%s,'Evidence','strike',%s,'Reviewed',now()) returning id", [OTHER, SELLER, ADMIN]).fetchone()[0])
        for reporter in [OTHER, fourth]:
            ids.append(database.execute("insert into public.user_reports(reporter_id,target_id,reason) values(%s,%s,'New evidence') returning id", [reporter, SELLER]).fetchone()[0])
        barrier = Barrier(2)
        def decide(report_id):
            with psycopg.connect(**database.info.get_parameters()) as connection:
                login(connection, ADMIN)
                barrier.wait(timeout=10)
                review(connection, report_id)
        with ThreadPoolExecutor(max_workers=2) as executor:
            list(executor.map(decide, ids[-2:]))
        assert database.execute("select count(*) from public.user_reports where target_id=%s and status='strike'", [SELLER]).fetchone() == (4,)
        assert database.execute('select banned_until > now() from auth.users where id=%s', [SELLER]).fetchone() == (True,)
    finally:
        database.execute('delete from public.user_reports where id=any(%s)', [ids])
        database.execute('update auth.users set banned_until=null where id=%s', [SELLER])
        database.execute('delete from auth.users where id=%s', [fourth])
