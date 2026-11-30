begin;

-- These tables were referenced by main's UI and purchase RPCs but had no
-- migration in the repository. Public profiles contain display names only.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text
);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
drop policy if exists "Students read display names" on public.profiles;
create policy "Students read display names" on public.profiles
for select to authenticated using (true);

create or replace function public.sync_profile_display_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name)
  values(new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'username'), ''), 'RPI student'))
  on conflict(id) do update set display_name=excluded.display_name;
  return new;
end;
$$;
revoke all on function public.sync_profile_display_name() from public, anon, authenticated;
drop trigger if exists sync_profile_display_name on auth.users;
create trigger sync_profile_display_name after insert or update of raw_user_meta_data
on auth.users for each row execute function public.sync_profile_display_name();
insert into public.profiles(id, display_name)
select id, coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''),
  nullif(trim(raw_user_meta_data->>'username'), ''), 'RPI student') from auth.users
on conflict(id) do nothing;

create table if not exists public.listing_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id bigint not null references public.listings(id) on delete cascade,
  primary key(user_id, listing_id)
);
alter table public.listing_favorites enable row level security;
revoke all on public.listing_favorites from anon, authenticated;
grant select, insert, delete on public.listing_favorites to authenticated;
drop policy if exists "Users read own favorites" on public.listing_favorites;
drop policy if exists "Users save visible listings" on public.listing_favorites;
drop policy if exists "Users delete own favorites" on public.listing_favorites;
create policy "Users read own favorites" on public.listing_favorites
for select to authenticated using(user_id=auth.uid());
create policy "Users save visible listings" on public.listing_favorites
for insert to authenticated with check(user_id=auth.uid() and exists(
  select 1 from public.listings where id=listing_id and moderation_status='approved'
));
create policy "Users delete own favorites" on public.listing_favorites
for delete to authenticated using(user_id=auth.uid());

commit;
