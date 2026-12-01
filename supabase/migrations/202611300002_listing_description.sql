begin;

alter table public.listings
  add column description text,
  add constraint listings_description_length_check
    check (char_length(description) <= 1000);

grant insert (description) on public.listings to authenticated;

notify pgrst, 'reload schema';

commit;
