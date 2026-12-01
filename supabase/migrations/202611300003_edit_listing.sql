-- Lets a seller edit their own active listing through one checked function.
-- Needs 202611240001_listing_course_code.sql and the wallet migration's status column.
-- Sellers still have no direct UPDATE access to public.listings.
begin;

create function public.edit_listing(
  p_listing_id bigint,
  p_name text,
  p_price numeric,
  p_category jsonb,
  p_condition text,
  p_course_code text
) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  item public.listings;
  patch public.listings;
  new_name text := trim(coalesce(p_name, ''));
  old_categories jsonb;
  new_status text;
begin
  if auth.uid() is null or not public.is_active_student(auth.uid()) then
    raise exception 'Active student account required' using errcode = '42501';
  end if;

  select * into item from public.listings where id = p_listing_id for update;
  if not found then
    raise exception 'Listing not found' using errcode = 'P0002';
  end if;
  if item.seller_id is distinct from auth.uid() then
    raise exception 'Only the seller can edit this listing' using errcode = '42501';
  end if;
  if item.moderation_status = 'removed' or item.status <> 'active' then
    raise exception 'Only active listings can be edited' using errcode = '55000';
  end if;

  if length(new_name) not between 1 and 200 then
    raise exception 'Enter a title of 1 to 200 characters' using errcode = '22023';
  end if;
  if p_price is null or p_price not between 0 and 1000000 then
    raise exception 'Enter a price between 0 and 1000000' using errcode = '22023';
  end if;
  if p_condition is null or p_condition not in ('New', 'Like new', 'Good condition', 'Fair') then
    raise exception 'Choose a valid condition' using errcode = '22023';
  end if;
  if p_category is null or jsonb_typeof(p_category) <> 'array' or jsonb_array_length(p_category) = 0
    or exists (
      select 1 from jsonb_array_elements(p_category) as entry(value)
      where jsonb_typeof(entry.value) <> 'string'
        or (entry.value #>> '{}') not in ('Textbooks', 'Electronics', 'Furniture', 'Clothing', 'Tickets')
    ) then
    raise exception 'Choose at least one valid category' using errcode = '22023';
  end if;
  if p_course_code is not null and (
    p_course_code !~ '^[A-Z]{3,4}-[0-9]{4}$' or not p_category ? 'Textbooks'
  ) then
    raise exception 'A course code like MATH-1010 only applies to textbooks' using errcode = '22023';
  end if;

  -- The stored categories may be a text[] or JSON text, depending on the deployment.
  old_categories := to_jsonb(item) -> 'category';
  if jsonb_typeof(old_categories) = 'string' then
    begin
      old_categories := (old_categories #>> '{}')::jsonb;
    exception when others then
      old_categories := jsonb_build_array(old_categories #>> '{}');
    end;
    if jsonb_typeof(old_categories) <> 'array' then
      old_categories := jsonb_build_array(old_categories #>> '{}');
    end if;
  end if;

  -- Reviewers judged the title, photo and categories. Changing them needs a fresh review,
  -- and editing a rejected listing resubmits it.
  new_status := case
    when item.moderation_status = 'rejected' then 'pending'
    when new_name is distinct from item.name then 'pending'
    when (select coalesce(jsonb_agg(value order by value), '[]') from jsonb_array_elements_text(old_categories) as old_entry(value))
      is distinct from
         (select coalesce(jsonb_agg(value order by value), '[]') from jsonb_array_elements_text(p_category) as new_entry(value))
      then 'pending'
    else item.moderation_status
  end;

  -- Assigning through a record keeps this correct for either category column type.
  patch := jsonb_populate_record(item, jsonb_build_object(
    'name', new_name, 'price', p_price, 'category', p_category,
    'condition', p_condition, 'course_code', p_course_code
  ));
  update public.listings
  set name = patch.name, price = patch.price, category = patch.category,
      condition = patch.condition, course_code = patch.course_code,
      moderation_status = new_status
  where id = item.id;

  return new_status;
end;
$$;

revoke all on function public.edit_listing(bigint, text, numeric, jsonb, text, text) from public, anon;
grant execute on function public.edit_listing(bigint, text, numeric, jsonb, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
