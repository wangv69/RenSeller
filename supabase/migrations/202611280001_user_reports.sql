begin;

create function public.is_active_student(user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = user_id
    and lower(email) like '%@rpi.edu' and email_confirmed_at is not null
    and deleted_at is null and (banned_until is null or banned_until <= now()));
$$;
revoke all on function public.is_active_student(uuid) from public;
grant execute on function public.is_active_student(uuid) to anon, authenticated;

create table public.user_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users(id),
  target_id uuid not null references auth.users(id),
  reason text not null check (length(trim(reason)) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending', 'strike', 'dismiss')),
  created_at timestamptz not null default now(),
  reviewer_id uuid references auth.users(id),
  review_reason text check (length(trim(review_reason)) between 1 and 500),
  reviewed_at timestamptz,
  check (reporter_id <> target_id),
  check ((status = 'pending' and reviewer_id is null and review_reason is null and reviewed_at is null)
    or (status <> 'pending' and reviewer_id is not null and review_reason is not null and reviewed_at is not null))
);
create unique index one_pending_report_per_pair on public.user_reports(reporter_id, target_id) where status = 'pending';
create index user_reports_target_status on public.user_reports(target_id, status);
alter table public.user_reports enable row level security;
revoke all on public.user_reports from anon, authenticated;
grant select on public.user_reports to authenticated;
create policy "Reporters and admins read reports" on public.user_reports for select to authenticated
using (reporter_id = auth.uid() or public.is_listing_admin());

create function public.report_user(target_user_id uuid, reason text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare report_id bigint;
begin
  if not public.is_active_student(auth.uid()) then
    raise exception 'Active student account required' using errcode = '42501';
  end if;
  if target_user_id is null or target_user_id = auth.uid()
    or not exists (select 1 from auth.users where id=target_user_id and deleted_at is null and lower(email) like '%@rpi.edu')
    or reason is null or length(trim(reason)) not between 1 and 1000 then
    raise exception 'Choose another student and a reason of 1 to 1000 characters' using errcode = '22023';
  end if;
  insert into public.user_reports(reporter_id, target_id, reason)
    values(auth.uid(), target_user_id, trim(reason)) returning id into report_id;
  return report_id;
end;
$$;

create function public.list_user_reports(page_offset integer default 0)
returns setof public.user_reports language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_listing_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if page_offset is null or page_offset < 0 then
    raise exception 'Invalid page offset' using errcode = '22023';
  end if;
  return query select * from public.user_reports where status = 'pending' order by created_at, id limit 51 offset page_offset;
end;
$$;

create function public.review_user_report(report_id bigint, decision text, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare item public.user_reports; strike_count integer;
begin
  if not public.is_listing_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if decision is null or decision not in ('strike', 'dismiss')
    or reason is null or length(trim(reason)) not between 1 and 500 then
    raise exception 'Choose a decision and a reason of 1 to 500 characters' using errcode = '22023';
  end if;
  select * into item from public.user_reports where id = report_id for update;
  if not found then raise exception 'Report no longer exists' using errcode = 'P0002'; end if;
  if item.status <> 'pending' then raise exception 'Report already reviewed; refresh' using errcode = '40001'; end if;
  if auth.uid() in (item.reporter_id, item.target_id) then
    raise exception 'Another administrator must review this report' using errcode = '42501';
  end if;
  -- Serialize reviews against the same account before counting strikes.
  perform 1 from auth.users where id = item.target_id for update;
  update public.user_reports set status = decision, reviewer_id = auth.uid(),
    review_reason = trim(review_user_report.reason), reviewed_at = now() where id = report_id;
  select count(*) into strike_count from public.user_reports where target_id = item.target_id and status = 'strike';
  if strike_count >= 3 then
    -- Keep the timestamp finite so Auth clients can serialize it as RFC 3339.
    update auth.users set banned_until = greatest(coalesce(banned_until, now()), now() + interval '100 years') where id = item.target_id;
  end if;
end;
$$;

create function public.get_account_standing(target_user_id uuid)
returns table(strikes bigint, banned boolean) language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.uid() <> target_user_id and not public.is_active_student(auth.uid())) then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if target_user_id is null or not exists(select 1 from auth.users where id = target_user_id and deleted_at is null) then
    raise exception 'Account not found' using errcode = '22023';
  end if;
  return query select (select count(*) from public.user_reports where target_id = target_user_id and status = 'strike'),
    coalesce(u.banned_until > now(), false) from auth.users u where u.id = target_user_id;
end;
$$;

revoke all on function public.report_user(uuid, text), public.list_user_reports(integer),
  public.review_user_report(bigint, text, text), public.get_account_standing(uuid) from public, anon, authenticated;
grant execute on function public.report_user(uuid, text), public.list_user_reports(integer),
  public.review_user_report(bigint, text, text), public.get_account_standing(uuid) to authenticated;

-- Restrictive policies also apply to existing JWTs and permissive legacy policies.
-- Covers tables on the purchasing/AI branches when those migrations are installed.
create function public.require_active_marketplace_actor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_active_student(auth.uid()) then
    raise exception 'Active student account required' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.require_active_marketplace_actor() from public, anon, authenticated;
do $$
declare table_name text;
begin
  foreach table_name in array array['listings', 'direct_messages', 'messaging_members', 'profiles',
    'listing_favorites', 'purchases', 'marketplace_transactions', 'fake_wallets', 'seller_ratings'] loop
    if to_regclass('public.' || table_name) is not null then
      execute format('create policy "Active accounts only" on public.%I as restrictive for all to authenticated using (public.is_active_student(auth.uid())) with check (public.is_active_student(auth.uid()))', table_name);
      -- SECURITY DEFINER purchasing functions bypass RLS; triggers still enforce bans.
      execute format('create trigger require_active_actor before insert or update or delete on public.%I for each row execute function public.require_active_marketplace_actor()', table_name);
    end if;
  end loop;
end;
$$;
create policy "Hide banned sellers" on public.listings as restrictive for select to anon, authenticated
using (public.is_active_student(seller_id) or public.is_listing_admin());
commit;
