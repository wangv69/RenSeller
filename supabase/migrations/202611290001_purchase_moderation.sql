begin;

-- Purchase history is created only by the transaction RPCs.
-- Supabase projects may grant ALL to API roles by default. TRUNCATE bypasses RLS.
revoke all on public.profiles, public.purchases, public.fake_wallets,
  public.marketplace_transactions, public.seller_ratings from anon, authenticated;
grant select on public.profiles, public.fake_wallets, public.marketplace_transactions to authenticated;
grant select on public.seller_ratings to anon, authenticated;
grant select on public.purchases to authenticated;
drop policy if exists "Buyers create purchases" on public.purchases;

create or replace function public.start_purchase(p_listing_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing public.listings%rowtype;
  v_buyer_balance numeric(10, 2);
  v_transaction_id bigint;
  v_listing_title text;
begin
  if not public.is_active_student(auth.uid()) then
    raise exception 'Active student account required' using errcode='42501';
  end if;
  select * into v_listing from public.listings where id = p_listing_id for update;
  if not found then raise exception 'Listing not found'; end if;
  if v_listing.moderation_status <> 'approved' or not public.is_active_student(v_listing.seller_id) then
    raise exception 'Approved listing from an active seller required' using errcode='42501';
  end if;
  if v_listing.status <> 'active' then raise exception 'This listing is no longer available'; end if;
  if v_listing.seller_id = auth.uid() then raise exception 'You cannot buy your own listing'; end if;

  select balance into v_buyer_balance
  from public.fake_wallets where user_id = auth.uid() for update;
  if v_buyer_balance is null then
    insert into public.fake_wallets (user_id) values (auth.uid()) returning balance into v_buyer_balance;
  end if;
  if v_buyer_balance < v_listing.price then raise exception 'Insufficient fake money'; end if;

  update public.fake_wallets
  set balance = balance - v_listing.price, updated_at = now()
  where user_id = auth.uid();

  update public.listings
  set status = 'reserved', reserved_by = auth.uid()
  where id = p_listing_id;

  insert into public.marketplace_transactions (buyer_id, seller_id, listing_id, amount)
  values (auth.uid(), v_listing.seller_id, p_listing_id, v_listing.price)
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
    'Purchase started for "' || v_listing_title ||
    '". I confirmed the demo transaction and will confirm when I receive the item.'
  );

  return json_build_object(
    'transaction_id', v_transaction_id,
    'balance', v_buyer_balance - v_listing.price,
    'seller_id', v_listing.seller_id
  );
end;
$$;


notify pgrst, 'reload schema';
commit;
