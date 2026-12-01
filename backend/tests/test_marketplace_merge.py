"""Exercise the combined migration chain against synthetic local accounts only."""
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile

import psycopg
import pytest

from test_listing_moderation import ADMIN, OTHER, SELLER, login, moderate, create_listing, database

ROOT = Path(__file__).resolve().parents[2]


def test_migration_versions_are_unique():
    versions = [path.name.split('_')[0] for path in (ROOT / 'supabase/migrations').glob('*.sql')]
    assert len(versions) == len(set(versions)), 'Supabase requires unique migration versions'


def test_moderation_migrations_leave_the_payment_team_version_available():
    # feat/purchasing at 5d1d0a8 already owns this published migration version.
    # Its fake-money toggle has not been merged into main yet.
    own_versions = [path.name.split('_')[0] for path in (ROOT / 'supabase/migrations').glob('*.sql') if path.name != '202611290001_fake_money_setting.sql']
    combined = own_versions + ['202611290001']
    assert len(combined) == len(set(combined)), 'Do not collide with the purchasing team migration'


@pytest.mark.parametrize('fixture_name', ['database', 'merged_database'])
def test_disposable_databases_need_only_loopback_tcp(request, fixture_name):
    connection = request.getfixturevalue(fixture_name)
    assert connection.execute("select current_setting('listen_addresses'), current_setting('unix_socket_directories')").fetchone() == ('127.0.0.1', '')


@pytest.fixture(scope='module')
def merged_database():
    if not shutil.which('initdb') or not shutil.which('pg_ctl'):
        if os.environ.get('REQUIRE_DATABASE_TESTS') == '1':
            pytest.fail('Required isolated database checks need PostgreSQL tools')
        pytest.skip('Local PostgreSQL tools unavailable')
    with tempfile.TemporaryDirectory(prefix='renseller-merged-') as directory:
        cluster = str(Path(directory) / 'data')
        with socket.socket() as listener:
            listener.bind(('127.0.0.1', 0))
            port = listener.getsockname()[1]
        subprocess.run(['initdb', '-D', cluster, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], check=True, capture_output=True)
        # The CI runner cannot write the system Unix-socket directory. All
        # fixture/worker connections use TCP; avoid creating Unix sockets.
        try:
            subprocess.run(['pg_ctl', '-D', cluster, '-l', str(Path(directory) / 'postgres.log'), '-o', f'-h 127.0.0.1 -p {port} -c unix_socket_directories=', '-w', 'start'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except subprocess.CalledProcessError:
            print((Path(directory) / 'postgres.log').read_text(encoding='utf-8', errors='replace'))
            raise
        try:
            with psycopg.connect(host='127.0.0.1', port=port, user='postgres', dbname='postgres', autocommit=True) as connection:
                connection.execute((ROOT / 'supabase/tests/listings_fixture.sql').read_text())
                # Base Supabase schema supplied outside this repository. Replace the
                # deliberately minimal transaction stub with the real main migration.
                connection.execute('drop table public.marketplace_transactions; alter table auth.users add column raw_user_meta_data jsonb default \'{}\'; create publication supabase_realtime; alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant all on sequences to anon, authenticated;')
                for migration in sorted((ROOT / 'supabase/migrations').glob('*.sql')):
                    if migration.name < '202611060001':
                        continue  # Messaging/storage have independent integration fixtures.
                    connection.execute(migration.read_text())
                yield connection
        finally:
            subprocess.run(['pg_ctl', '-D', cluster, '-m', 'immediate', '-w', 'stop'], check=True, capture_output=True)


@pytest.fixture
def merged_sql(merged_database):
    with merged_database.transaction(force_rollback=True):
        merged_database.execute('update public.marketplace_settings set fake_money_enabled=true')
        merged_database.execute('delete from public.listings where id = -1')
        yield merged_database


def approved(sql):
    login(sql, SELLER)
    listing = create_listing(sql)
    login(sql, ADMIN)
    moderate(sql, listing)
    login(sql, OTHER)
    return listing


def test_listing_description_preserves_visibility_permissions_and_length(merged_sql):
    sql = merged_sql
    login(sql, SELLER)
    old_listing = create_listing(sql)
    assert sql.execute('select description from public.listings where id=%s', [old_listing]).fetchone() == (None,)
    description = 'x' * 1000
    insert = '''insert into public.listings (seller_id, name, price, category, description)
        values (%s, 'Lamp', 12, 'Furniture', %s) returning id'''
    listing = sql.execute(insert, [SELLER, description]).fetchone()[0]
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.errors.CheckViolation):
        sql.execute(insert, [SELLER, 'x' * 1001])
    login(sql, OTHER)
    assert sql.execute('select description from public.listings where id=%s', [listing]).fetchone() is None
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute(insert, [SELLER, 'Forged description'])
    login(sql, ADMIN)
    assert sql.execute('select description from public.listings where id=%s', [listing]).fetchone() == (description,)
    moderate(sql, listing)
    login(sql, None)
    assert sql.execute('select description from public.listings where id=%s', [listing]).fetchone() == (description,)


def test_group_admin_enables_demo_and_in_person_preserves_wallet(merged_sql):
    sql = merged_sql
    listing = approved(sql)
    login(sql, ADMIN)
    sql.execute('select public.set_fake_money_enabled(false)')
    login(sql, OTHER)
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute('select public.set_fake_money_enabled(true)')
    transaction = sql.execute(
        'select public.start_purchase(%s, false)', [listing]
    ).fetchone()[0]['transaction_id']
    sql.execute('select public.confirm_receipt(%s)', [transaction])
    assert sql.execute('select balance from public.fake_wallets').fetchone() == (500,)
    assert sql.execute('select status from public.purchases').fetchone() == ('Completed',)
    login(sql, ADMIN)
    sql.execute('select public.set_fake_money_enabled(true)')


def start(sql, listing):
    return sql.execute('select public.start_purchase(%s, true)', [listing]).fetchone()[0]['transaction_id']


def test_reservation_receipt_rating_and_permissions_survive_merge(merged_sql):
    sql = merged_sql
    listing = approved(sql)
    transaction = start(sql, listing)
    assert sql.execute('select balance from public.fake_wallets').fetchall() == [(488,)]
    assert sql.execute('select status from public.purchases').fetchall() == [('Pending',)]
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.Error):
        start(sql, listing)
    login(sql, SELLER)
    assert sql.execute('delete from public.listings where id=%s returning id', [listing]).fetchall() == []
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.Error):
        sql.execute('select public.confirm_receipt(%s)', [transaction])
    login(sql, OTHER)
    sql.execute('select public.confirm_receipt(%s)', [transaction])
    sql.execute('select public.rate_seller(%s,%s,5)', [transaction, SELLER])
    assert sql.execute('select status from public.purchases').fetchone() == ('Completed',)
    login(sql, SELLER)
    assert sql.execute('select balance from public.fake_wallets').fetchone() == (512,)
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.Error):
        sql.execute('select public.rate_seller(%s,%s,5)', [transaction, SELLER])
    login(sql, ADMIN)
    assert sql.execute('select * from public.purchases').fetchall() == []


def test_cancellation_refunds_and_restores_listing(merged_sql):
    sql = merged_sql
    listing = approved(sql)
    transaction = start(sql, listing)
    sql.execute('select public.cancel_purchase(%s)', [transaction])
    assert sql.execute('select balance from public.fake_wallets').fetchone() == (500,)
    assert sql.execute('select status from public.listings where id=%s', [listing]).fetchone() == ('active',)
    assert sql.execute('select status from public.purchases').fetchone() == ('Cancelled',)
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.Error):
        sql.execute('select public.cancel_purchase(%s)', [transaction])


def test_unapproved_listing_cannot_be_bought_by_known_id(merged_sql):
    sql = merged_sql
    login(sql, SELLER)
    listing = create_listing(sql)
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        start(sql, listing)


@pytest.mark.parametrize('status', ['pending', 'rejected', 'removed'])
def test_listing_guard_survives_replacement_by_a_team_purchase_rpc(merged_sql, status):
    sql = merged_sql
    # Exercise a SECURITY DEFINER reservation without copying either team's
    # payment implementation. This boundary also exists in the two-argument RPC
    # on feat/purchasing: it reserves the listing for the current buyer.
    sql.execute('''create function public.integration_reserve(listing_id bigint)
        returns void language sql security definer set search_path='' as $$
          update public.listings set status='reserved', reserved_by=auth.uid()
          where id=listing_id;
        $$''')
    login(sql, SELLER)
    listing = create_listing(sql)
    if status != 'pending':
        sql.execute('reset role')
        sql.execute('update public.listings set moderation_status=%s where id=%s', [status, listing])
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute('select public.integration_reserve(%s)', [listing])


def test_banned_seller_cannot_be_bought_and_banned_buyer_cannot_spend(merged_sql):
    sql = merged_sql
    listing = approved(sql)
    sql.execute('reset role')
    sql.execute("update auth.users set banned_until=now()+interval '1 day' where id=%s", [SELLER])
    login(sql, OTHER)
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.errors.InsufficientPrivilege):
        start(sql, listing)
    sql.execute('reset role')
    sql.execute('update auth.users set banned_until=null where id=%s', [SELLER])
    sql.execute("update auth.users set banned_until=now()+interval '1 day' where id=%s", [OTHER])
    login(sql, OTHER)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        start(sql, listing)


@pytest.mark.parametrize('identity', [None, SELLER])
def test_anonymous_and_owner_cannot_purchase(merged_sql, identity):
    sql = merged_sql
    listing = approved(sql)
    login(sql, identity)
    with pytest.raises(psycopg.Error):
        start(sql, listing)


def test_favorites_persist_privately_and_forged_purchases_are_rejected(merged_sql):
    sql = merged_sql
    listing = approved(sql)
    sql.execute('insert into public.listing_favorites(user_id,listing_id) values(%s,%s)', [OTHER, listing])
    login(sql, SELLER)
    assert sql.execute('select * from public.listing_favorites').fetchall() == []
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute('insert into public.listing_favorites(user_id,listing_id) values(%s,%s)', [OTHER, listing])
    login(sql, OTHER)
    assert sql.execute('select listing_id from public.listing_favorites').fetchall() == [(listing,)]
    with sql.transaction(force_rollback=True), pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute("insert into public.purchases(buyer_id,seller_id,title,amount) values(%s,%s,'Forged',1)", [OTHER, SELLER])


@pytest.mark.parametrize('table', ['profiles', 'purchases', 'fake_wallets', 'marketplace_transactions', 'seller_ratings'])
@pytest.mark.parametrize('role', ['anon', 'authenticated'])
def test_default_supabase_grants_cannot_bypass_marketplace_rls(merged_sql, table, role):
    assert merged_sql.execute('select has_table_privilege(%s,%s,\'TRUNCATE\')', [role, 'public.' + table]).fetchone() == (False,)


@pytest.mark.parametrize('rating', [None, 0, 6])
def test_invalid_ratings_are_rejected(merged_sql, rating):
    sql = merged_sql
    transaction = start(sql, approved(sql))
    sql.execute('select public.confirm_receipt(%s)', [transaction])
    with pytest.raises(psycopg.Error):
        sql.execute('select public.rate_seller(%s,%s,%s)', [transaction, SELLER, rating])
