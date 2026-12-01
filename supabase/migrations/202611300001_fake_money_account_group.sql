begin;

create or replace function public.set_fake_money_enabled(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Read current membership so a revoked admin cannot use an older JWT.
  if not exists (
    select 1
    from auth.users
    where id = auth.uid()
      and raw_app_meta_data->>'group' = 'admin'
  ) then
    raise insufficient_privilege using message = 'Only admins can change marketplace payment settings';
  end if;
  if p_enabled is null then
    raise null_value_not_allowed using message = 'A payment setting is required';
  end if;
  update public.marketplace_settings set fake_money_enabled = p_enabled where singleton;
end;
$$;

commit;
