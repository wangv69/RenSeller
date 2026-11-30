begin;
create role listing_agent nologin;
grant usage on schema public to listing_agent;
alter table public.listings add column agent_review_reason text;

alter table public.listing_moderation_events alter column actor_id drop not null;
alter table public.listing_moderation_events add column source text not null default 'human'
  check (source in ('human', 'agent'));
alter table public.listing_moderation_events add constraint moderation_actor_source
  check ((source = 'human' and actor_id is not null) or (source = 'agent' and actor_id is null));

create table public.listing_agent_reviews (
  listing_id bigint primary key,
  outcome text not null check (outcome in ('approve', 'needs_review')),
  confidence numeric not null check (confidence between 0 and 1),
  reason text not null check (length(trim(reason)) between 1 and 500),
  model text not null check (length(trim(model)) between 1 and 200),
  reviewed_at timestamptz not null default now()
);
alter table public.listing_agent_reviews enable row level security;
revoke all on public.listing_agent_reviews from anon, authenticated;
grant select on public.listing_agent_reviews to authenticated;
create policy "Admins read agent reviews" on public.listing_agent_reviews for select to authenticated using (public.is_listing_admin());

create function public.agent_pending_listings(batch_size integer)
returns setof jsonb language plpgsql security definer set search_path = '' as $$
begin
  if batch_size is null or batch_size not between 1 and 50 then
    raise exception 'Batch size must be between 1 and 50' using errcode = '22023';
  end if;
  return query select to_jsonb(l) from public.listings l
    where l.moderation_status = 'pending' and public.is_active_student(l.seller_id)
      and not exists (select 1 from public.listing_agent_reviews where listing_id = l.id)
    order by l.id limit batch_size;
end;
$$;

create function public.apply_listing_agent_review(expected_listing jsonb, decision text, confidence numeric, reason text, model text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare item public.listings; outcome text;
begin
  if decision is null or decision not in ('approve', 'needs_review')
    or confidence is null or confidence not between 0 and 1
    or reason is null or length(trim(reason)) not between 1 and 500
    or model is null or length(trim(model)) not between 1 and 200 then
    raise exception 'Invalid agent review' using errcode = '22023';
  end if;
  select * into item from public.listings where id = (expected_listing ->> 'id')::bigint for update;
  if not found or item.moderation_status <> 'pending' or to_jsonb(item) is distinct from expected_listing
    or not public.is_active_student(item.seller_id)
    or exists(select 1 from public.listing_agent_reviews where listing_id = item.id) then return false; end if;
  outcome := case when decision = 'approve' and confidence >= 0.95 then 'approve' else 'needs_review' end;
  insert into public.listing_agent_reviews(listing_id, outcome, confidence, reason, model)
    values(item.id, outcome, confidence, trim(reason), trim(model));
  update public.listings set agent_review_reason = trim(reason) where id = item.id;
  if outcome = 'approve' then
    update public.listings set moderation_status = 'approved' where id = item.id;
    insert into public.listing_moderation_events(listing_id, actor_id, action, reason, source)
      values(item.id, null, 'approve', trim(reason), 'agent');
  end if;
  return true;
end;
$$;
revoke all on function public.agent_pending_listings(integer), public.apply_listing_agent_review(jsonb,text,numeric,text,text) from public, anon, authenticated;
grant execute on function public.agent_pending_listings(integer), public.apply_listing_agent_review(jsonb,text,numeric,text,text) to listing_agent;

-- Keep a reviewed photo immutable for browser callers while any listing uses it.
-- The UI deletes the listing before cleaning up its photo.
create function public.is_referenced_listing_image(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.listings where image_path = object_name);
$$;
revoke all on function public.is_referenced_listing_image(text) from public, anon, authenticated;
grant execute on function public.is_referenced_listing_image(text) to authenticated;
create policy "Students reference their own photos" on public.listings as restrictive for insert to authenticated
with check (image_path is null or split_part(image_path, '/', 1) = auth.uid()::text);
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'create policy "Do not replace referenced listing photos" on storage.objects as restrictive for insert to authenticated with check (bucket_id <> ''listing-images'' or not public.is_referenced_listing_image(name))';
    execute 'create policy "Do not edit referenced listing photos" on storage.objects as restrictive for update to authenticated using (bucket_id <> ''listing-images'' or not public.is_referenced_listing_image(name)) with check (bucket_id <> ''listing-images'' or not public.is_referenced_listing_image(name))';
    execute 'create policy "Do not delete referenced listing photos" on storage.objects as restrictive for delete to authenticated using (bucket_id <> ''listing-images'' or not public.is_referenced_listing_image(name))';
  end if;
end;
$$;
commit;
