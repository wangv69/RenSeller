"""Characterize multi-category API payloads with either deployed category type."""
import json

import pytest
from psycopg.types.json import Jsonb

from test_listing_moderation import ADMIN, OTHER, SELLER, database, login, moderate, sql


@pytest.mark.parametrize('storage_type', ['text', 'text[]'])
def test_multiple_categories_round_trip_through_review_and_cross_account_reads(sql, storage_type):
    if storage_type == 'text[]':
        sql.execute('alter table public.listings alter column category type text[] using array[category]')
    login(sql)
    categories = ['Electronics', 'Furniture']
    payload = Jsonb({'seller_id': SELLER, 'name': 'Bundle', 'price': 10,
                    'category': categories, 'condition': 'Good condition'})
    listing = sql.execute('''
        insert into public.listings (seller_id, name, price, category, condition)
        select seller_id, name, price, category, condition
        from jsonb_populate_record(null::public.listings, %s)
        returning id
    ''', [payload]).fetchone()[0]
    login(sql, OTHER)
    assert sql.execute('select id from public.listings where id=%s', [listing]).fetchall() == []
    login(sql, ADMIN)
    moderate(sql, listing)
    login(sql, OTHER)
    category = sql.execute('select category from public.listings where id=%s', [listing]).fetchone()[0]
    assert (json.loads(category) if storage_type == 'text' else category) == categories
