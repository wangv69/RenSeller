set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","user_metadata":{"group":"admin"}}';

do $$
begin
  assert (select fake_money_enabled from public.marketplace_settings) = false,
    'New purchases should default to in-person payment';
  begin
    perform public.set_fake_money_enabled(true);
    raise exception 'Editable metadata granted admin access';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.marketplace_settings set fake_money_enabled = true;
    raise exception 'Direct settings update bypassed admin authorization';
  exception when insufficient_privilege then null;
  end;
  assert not exists (select 1 from public.marketplace_transactions), 'Cross-account transaction data leaked';
  begin
    perform public.confirm_receipt(1);
    raise exception 'Another account confirmed receipt';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cancel_purchase(2);
    raise exception 'Another account canceled a purchase';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set role anon;
do $$
begin
  begin
    perform public.set_fake_money_enabled(true);
    raise exception 'Anonymous user toggled fake money';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.start_purchase(3, false);
    raise exception 'Anonymous user started a purchase';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
do $$
begin
  begin
    perform public.start_purchase(3, true);
    raise exception 'Checkout accepted stale payment terms';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.confirm_receipt(1);
  assert (public.cancel_purchase(2)->>'refund')::numeric = 10, 'Existing escrow was not refunded';
  assert public.start_purchase(5, false)->>'balance' is null, 'In-person purchase used a wallet';
  assert (select balance from public.fake_wallets) = 490, 'Unexpected buyer wallet balance';
end;
$$;

reset role;
update auth.users set raw_app_meta_data = '{"group":"admin"}'
where id = '00000000-0000-0000-0000-000000000003';
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","app_metadata":{"group":"user"}}';
do $$
begin
  begin
    perform public.set_fake_money_enabled(null);
    raise exception 'A null toggle was accepted';
  exception when null_value_not_allowed then null;
  end;
  perform public.set_fake_money_enabled(true);
  assert (select fake_money_enabled from public.marketplace_settings);
end;
$$;

set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
do $$
declare
  v_cancel_id bigint;
  v_demo_id bigint;
begin
  perform public.confirm_receipt(3);
  assert (public.start_purchase(3, true)->>'balance')::numeric = 480, 'Demo purchase did not debit buyer';
  v_demo_id := (select id from public.marketplace_transactions where listing_id = 3);
  perform public.cancel_purchase(v_demo_id);
  begin
    perform public.start_purchase(5, true);
    raise exception 'Unavailable listing was purchased again';
  exception when raise_exception then
    if sqlerrm <> 'This listing is no longer available' then raise; end if;
  end;
end;
$$;

set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","app_metadata":{"group":"admin"}}';
select public.set_fake_money_enabled(false);
do $$
begin
  assert not (select fake_money_enabled from public.marketplace_settings);
  assert (select balance from public.fake_wallets) = 510, 'Seller received funds for an in-person order';
  begin
    perform public.start_purchase(4, false);
    raise exception 'Seller purchased their own listing';
  exception when raise_exception then
    if sqlerrm <> 'You cannot buy your own listing' then raise; end if;
  end;
  assert exists (select 1 from public.direct_messages where body like '%pay in person%');
end;
$$;

set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
do $$
declare
  v_cancel_id bigint;
begin
  v_cancel_id := (public.start_purchase(4, false)->>'transaction_id')::bigint;
  assert public.cancel_purchase(v_cancel_id)->>'refund' is null, 'In-person cancellation issued a refund';
  assert (select balance from public.fake_wallets) = 490;
end;
$$;

reset role;
update auth.users set raw_app_meta_data = '{"group":"user"}'
where id = '00000000-0000-0000-0000-000000000002';
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","app_metadata":{"group":"admin"}}';
do $$
begin
  perform public.set_fake_money_enabled(true);
  raise exception 'A stale admin group granted access';
exception when insufficient_privilege then null;
end;
$$;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","app_metadata":{"role":"admin"}}';
do $$
begin
  perform public.set_fake_money_enabled(true);
  raise exception 'The legacy role granted access';
exception when insufficient_privilege then null;
end;
$$;
reset role;
do $$
begin
  assert (select status from public.listings where id = 4) = 'active', 'Canceled reservation was not released';
  assert (select status from public.listings where id = 5) = 'sold', 'Completed pickup was not marked sold';
  assert exists (select 1 from public.purchases where listing_id = 5 and status = 'Completed');
  assert exists (select 1 from public.purchases where listing_id = 4 and status = 'Cancelled');
end;
$$;
