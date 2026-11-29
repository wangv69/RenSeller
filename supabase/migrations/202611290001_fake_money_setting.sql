begin;

create table public.marketplace_settings (
  singleton boolean primary key default true check (singleton),
  fake_money_enabled boolean not null
);

insert into public.marketplace_settings (fake_money_enabled) values (false);

alter table public.marketplace_settings enable row level security;
revoke all on public.marketplace_settings from public, anon, authenticated;
grant select on public.marketplace_settings to authenticated;
create policy "Signed-in users read marketplace settings"
on public.marketplace_settings for select to authenticated using (true);

create function public.set_fake_money_enabled(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
    raise insufficient_privilege using message = 'Only admins can change marketplace payment settings';
  end if;
  if p_enabled is null then
    raise null_value_not_allowed using message = 'A payment setting is required';
  end if;
  update public.marketplace_settings set fake_money_enabled = p_enabled where singleton;
end;
$$;

revoke all on function public.set_fake_money_enabled(boolean) from public, anon, authenticated;
grant execute on function public.set_fake_money_enabled(boolean) to authenticated;

-- Every transaction created before this migration was funded by the demo wallet.
alter table public.marketplace_transactions add column fake_money_used boolean not null default true;
alter table public.marketplace_transactions alter column fake_money_used drop default;

drop function public.start_purchase(bigint);

create function public.start_purchase(p_listing_id bigint, p_fake_money_enabled boolean)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing public.listings%rowtype;
  v_buyer_balance numeric(10, 2);
  v_fake_money_enabled boolean;
  v_transaction_id bigint;
  v_listing_title text;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;

  -- Keep the payment mode stable until the reservation commits.
  select fake_money_enabled into strict v_fake_money_enabled
  from public.marketplace_settings
  where singleton
  for share;

  if p_fake_money_enabled is distinct from v_fake_money_enabled then
    raise sqlstate 'PT409' using message = 'Payment mode changed. Review the updated terms and confirm again.';
  end if;

  select * into v_listing from public.listings where id = p_listing_id for update;
  if not found then raise exception 'Listing not found'; end if;
  if v_listing.status <> 'active' then raise exception 'This listing is no longer available'; end if;
  if v_listing.seller_id = auth.uid() then raise exception 'You cannot buy your own listing'; end if;

  if v_fake_money_enabled then
    select balance into v_buyer_balance
    from public.fake_wallets where user_id = auth.uid() for update;
    if v_buyer_balance is null then
      insert into public.fake_wallets (user_id) values (auth.uid()) returning balance into v_buyer_balance;
    end if;
    if v_buyer_balance < v_listing.price then raise exception 'Insufficient fake money'; end if;
    update public.fake_wallets
    set balance = balance - v_listing.price, updated_at = now()
    where user_id = auth.uid();
  end if;

  update public.listings
  set status = 'reserved', reserved_by = auth.uid()
  where id = p_listing_id;

  insert into public.marketplace_transactions (buyer_id, seller_id, listing_id, amount, fake_money_used)
  values (auth.uid(), v_listing.seller_id, p_listing_id, v_listing.price, v_fake_money_enabled)
  returning id into v_transaction_id;

  insert into public.purchases
    (buyer_id, seller_id, listing_id, title, seller_name, amount, status)
  values
    (auth.uid(), v_listing.seller_id, p_listing_id, v_listing.name,
     coalesce((select display_name from public.profiles where id = v_listing.seller_id), 'RPI student'),
     v_listing.price, 'Pending');

  v_listing_title := v_listing.name;
  insert into public.direct_messages (sender_id, recipient_id, body)
  values (
    auth.uid(),
    v_listing.seller_id,
    'Purchase started for "' || v_listing_title || '". ' ||
    case when v_fake_money_enabled then
      'I confirmed the demo transaction and will confirm when I receive the item.'
    else
      'Can we arrange a time and place to meet? I will pay in person and confirm receipt after pickup.'
    end
  );

  return json_build_object(
    'transaction_id', v_transaction_id,
    'balance', v_buyer_balance - v_listing.price,
    'seller_id', v_listing.seller_id
  );
end;
$$;

create or replace function public.confirm_receipt(p_transaction_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transaction public.marketplace_transactions%rowtype;
  v_listing_title text;
  v_seller_name text;
begin
  select * into v_transaction
  from public.marketplace_transactions
  where id = p_transaction_id
  for update;
  if not found then raise exception 'Transaction not found'; end if;
  if v_transaction.buyer_id is distinct from auth.uid() then raise insufficient_privilege using message = 'Only the buyer can confirm receipt'; end if;
  if v_transaction.status <> 'pending_receipt' then raise exception 'Transaction is no longer pending'; end if;

  if v_transaction.fake_money_used then
    insert into public.fake_wallets (user_id) values (v_transaction.seller_id)
    on conflict (user_id) do nothing;
    update public.fake_wallets
    set balance = balance + v_transaction.amount, updated_at = now()
    where user_id = v_transaction.seller_id;
  end if;

  update public.marketplace_transactions
  set status = 'completed', completed_at = now()
  where id = p_transaction_id;

  update public.listings
  set status = 'sold', reserved_by = null, sold_at = now()
  where id = v_transaction.listing_id;

  update public.purchases
  set status = 'Completed', purchased_at = now()
  where buyer_id = v_transaction.buyer_id
    and listing_id = v_transaction.listing_id
    and status = 'Pending';

  select name into v_listing_title from public.listings where id = v_transaction.listing_id;
  v_listing_title := coalesce(v_listing_title, 'the item');
  select display_name into v_seller_name from public.profiles where id = v_transaction.seller_id;

  insert into public.direct_messages (sender_id, recipient_id, body)
  values (
    v_transaction.buyer_id,
    v_transaction.seller_id,
    'I confirmed receipt of "' || v_listing_title || '".' ||
    case when v_transaction.fake_money_used then
      ' Demo payment of $' || v_transaction.amount::text || ' has been released.'
    else '' end
  );

  return json_build_object(
    'transaction_id', p_transaction_id,
    'status', 'completed',
    'seller_id', v_transaction.seller_id,
    'seller_name', coalesce(v_seller_name, 'RPI student')
  );
end;
$$;

create or replace function public.cancel_purchase(p_transaction_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transaction public.marketplace_transactions%rowtype;
  v_listing_title text;
begin
  select * into v_transaction
  from public.marketplace_transactions
  where id = p_transaction_id
  for update;
  if not found then raise exception 'Transaction not found'; end if;
  if v_transaction.buyer_id is distinct from auth.uid() then raise insufficient_privilege using message = 'Only the buyer can cancel'; end if;
  if v_transaction.status <> 'pending_receipt' then raise exception 'Transaction is no longer pending'; end if;

  if v_transaction.fake_money_used then
    update public.fake_wallets
    set balance = balance + v_transaction.amount, updated_at = now()
    where user_id = v_transaction.buyer_id;
  end if;

  select name into v_listing_title from public.listings where id = v_transaction.listing_id;
  v_listing_title := coalesce(v_listing_title, 'the item');

  update public.listings
  set status = 'active', reserved_by = null
  where id = v_transaction.listing_id;

  update public.marketplace_transactions
  set status = 'cancelled', cancelled_at = now()
  where id = p_transaction_id;

  update public.purchases
  set status = 'Cancelled'
  where buyer_id = v_transaction.buyer_id
    and listing_id = v_transaction.listing_id
    and status = 'Pending';

  insert into public.direct_messages (sender_id, recipient_id, body)
  values (
    v_transaction.buyer_id,
    v_transaction.seller_id,
    'I canceled the purchase of "' || v_listing_title ||
    '". The listing has been returned to the marketplace.' ||
    case when v_transaction.fake_money_used then ' My demo funds were refunded.' else '' end
  );

  insert into public.direct_messages (sender_id, recipient_id, body)
  values (
    v_transaction.seller_id,
    v_transaction.buyer_id,
    'The buyer canceled "' || v_listing_title ||
    '". The item has been placed back on the listings.'
  );

  return json_build_object(
    'transaction_id', p_transaction_id,
    'status', 'cancelled',
    'refund', case when v_transaction.fake_money_used then v_transaction.amount end
  );
end;
$$;

revoke all on function public.start_purchase(bigint, boolean) from public, anon, authenticated;
grant execute on function public.start_purchase(bigint, boolean) to authenticated;

commit;
