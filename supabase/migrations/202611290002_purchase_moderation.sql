begin;

-- Purchase history is created only by the transaction RPCs.
-- Supabase projects may grant ALL to API roles by default. TRUNCATE bypasses RLS.
revoke all on public.profiles, public.purchases, public.fake_wallets,
  public.marketplace_transactions, public.seller_ratings from anon, authenticated;
grant select on public.profiles, public.fake_wallets, public.marketplace_transactions to authenticated;
grant select on public.seller_ratings to anon, authenticated;
grant select on public.purchases to authenticated;
drop policy if exists "Buyers create purchases" on public.purchases;

-- Keep the purchasing team's RPC implementation and signatures untouched.
-- Their current and upcoming physical/demo flows both reserve the listing.
create function public.require_reviewed_listing_for_reservation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'reserved' and
    (old.status is distinct from new.status or old.reserved_by is distinct from new.reserved_by) then
    if new.moderation_status <> 'approved'
      or not public.is_active_student(new.seller_id)
      or not public.is_active_student(new.reserved_by) then
      raise exception 'Approved listing and active buyer/seller required' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.require_reviewed_listing_for_reservation() from public, anon, authenticated;
create trigger require_reviewed_listing_for_reservation
before update of status, reserved_by on public.listings
for each row execute function public.require_reviewed_listing_for_reservation();

notify pgrst, 'reload schema';
commit;
