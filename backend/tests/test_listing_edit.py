"""Real RLS/RPC checks for editing a listing, in the same disposable cluster as moderation."""
import json

import psycopg
import pytest

from test_listing_moderation import ADMIN, OTHER, SELLER, create_listing, database, login, moderate, sql


def approved_listing(sql):
    login(sql)
    listing = create_listing(sql)
    login(sql, ADMIN)
    moderate(sql, listing)
    login(sql)
    return listing


def edit(sql, listing, **values):
    fields = {
        'name': 'Book',
        'price': 12,
        'category': ['Textbooks'],
        'condition': 'New',
        'course_code': None,
        **values,
    }
    return sql.execute(
        'select public.edit_listing(%s, %s, %s::numeric, %s::jsonb, %s, %s)',
        [listing, fields['name'], fields['price'], json.dumps(fields['category']), fields['condition'], fields['course_code']],
    ).fetchone()[0]


def row(sql, listing):
    sql.execute('reset role')
    return sql.execute(
        'select name, price, condition, course_code, moderation_status from public.listings where id=%s', [listing]
    ).fetchone()


def test_owner_changes_price_condition_and_course_without_losing_approval(sql):
    listing = approved_listing(sql)
    result = edit(sql, listing, price=9.5, condition='Fair', course_code='MATH-1010')
    assert result == 'approved'
    assert row(sql, listing) == ('Book', 9.5, 'Fair', 'MATH-1010', 'approved')


def test_saving_an_unchanged_title_and_categories_keeps_the_listing_public(sql):
    listing = approved_listing(sql)
    assert edit(sql, listing, name='  Book  ', price=3) == 'approved'
    login(sql, None)
    assert sql.execute('select id from public.listings where id=%s', [listing]).fetchall() == [(listing,)]


def test_changing_the_title_sends_the_listing_back_to_review(sql):
    listing = approved_listing(sql)
    assert edit(sql, listing, name='Different book') == 'pending'
    login(sql, None)
    assert sql.execute('select id from public.listings where id=%s', [listing]).fetchall() == []
    login(sql, ADMIN)
    assert sql.execute('select moderation_status from public.listings where id=%s', [listing]).fetchone() == ('pending',)


def test_changing_the_categories_sends_the_listing_back_to_review(sql):
    listing = approved_listing(sql)
    assert edit(sql, listing, category=['Textbooks', 'Electronics']) == 'pending'


def test_editing_a_rejected_listing_resubmits_it(sql):
    login(sql)
    listing = create_listing(sql)
    login(sql, ADMIN)
    moderate(sql, listing, 'reject')
    login(sql)
    assert edit(sql, listing, price=4) == 'pending'
    assert row(sql, listing)[4] == 'pending'


@pytest.mark.parametrize('storage_type', ['text', 'text[]'])
def test_categories_are_stored_in_either_deployed_shape(sql, storage_type):
    listing = approved_listing(sql)
    if storage_type == 'text[]':
        sql.execute('reset role')
        sql.execute('alter table public.listings alter column category type text[] using array[category]')
        login(sql)
    edit(sql, listing, category=['Electronics', 'Furniture'])
    sql.execute('reset role')
    stored = sql.execute('select category from public.listings where id=%s', [listing]).fetchone()[0]
    assert (json.loads(stored) if storage_type == 'text' else stored) == ['Electronics', 'Furniture']


def test_unchanged_categories_are_recognized_in_the_array_shape(sql):
    listing = approved_listing(sql)
    sql.execute('reset role')
    sql.execute('alter table public.listings alter column category type text[] using array[category]')
    login(sql)
    assert edit(sql, listing, price=7) == 'approved'


@pytest.mark.parametrize('identity,claims', [
    (OTHER, {}),
    (ADMIN, {}),
    (OTHER, {'app_metadata': {'group': 'admin'}}),
    (None, {}),
])
def test_only_the_seller_can_edit(sql, identity, claims):
    listing = approved_listing(sql)
    login(sql, identity, **claims)
    with pytest.raises(psycopg.errors.InsufficientPrivilege), sql.transaction():
        edit(sql, listing, price=1)
    assert row(sql, listing)[1] == 12


@pytest.mark.parametrize('status', ['reserved', 'sold'])
def test_only_active_listings_can_be_edited(sql, status):
    listing = approved_listing(sql)
    sql.execute('reset role')
    sql.execute('update public.listings set status=%s where id=%s', [status, listing])
    login(sql)
    with pytest.raises(psycopg.errors.ObjectNotInPrerequisiteState), sql.transaction():
        edit(sql, listing, price=1)


def test_removed_listings_cannot_be_edited(sql):
    listing = approved_listing(sql)
    login(sql, ADMIN)
    moderate(sql, listing, 'remove', expected='approved')
    login(sql)
    with pytest.raises(psycopg.errors.ObjectNotInPrerequisiteState), sql.transaction():
        edit(sql, listing, price=1)


def test_a_banned_seller_cannot_edit(sql):
    listing = approved_listing(sql)
    sql.execute('reset role')
    sql.execute("update auth.users set banned_until = now() + interval '1 day' where id=%s", [SELLER])
    login(sql)
    with pytest.raises(psycopg.errors.InsufficientPrivilege), sql.transaction():
        edit(sql, listing, price=1)


@pytest.mark.parametrize('values', [
    {'name': '   '},
    {'name': 'x' * 201},
    {'price': -1},
    {'price': 1000001},
    {'category': []},
    {'category': ['Weapons']},
    {'category': 'Textbooks'},
    {'condition': 'Mint'},
    {'course_code': 'math1010'},
    {'category': ['Furniture'], 'course_code': 'MATH-1010'},
])
def test_invalid_edits_are_rejected_and_change_nothing(sql, values):
    listing = approved_listing(sql)
    with pytest.raises(psycopg.errors.InvalidParameterValue), sql.transaction():
        edit(sql, listing, **values)
    assert row(sql, listing) == ('Book', 12, 'New', None, 'approved')


def test_a_missing_listing_is_reported(sql):
    login(sql)
    with pytest.raises(psycopg.errors.NoDataFound), sql.transaction():
        edit(sql, -999)


def test_sellers_still_cannot_update_listings_directly(sql):
    listing = approved_listing(sql)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        sql.execute("update public.listings set name='Sneaky title' where id=%s", [listing])
