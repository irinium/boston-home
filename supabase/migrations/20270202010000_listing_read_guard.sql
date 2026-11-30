-- Close bulk reads of other members' listings (T27).
--
-- Until now listings_select let any trusted member read every visible listing straight from the
-- table, with photo paths and coordinates and no limit, and search returned the same fields for
-- 630 rows per filter combination. That made the map's daily budget pointless. Now:
--   * the table is readable only by its owner;
--   * the listing screen gets the photo paths from listing_detail(),
--     which spends the same daily "card" budget as the map's listing cards;
--   * listing photos are readable only for listings the member opened in the last 24 hours, and
--     only once a moderator approved them (T24); cards list and count only approved photos;
--   * search no longer returns photo paths or coordinates (the app never used them there;
--     the map returns points under its own budget);
--   * report and block work by listing id, outside the budget, so a member can always act on a
--     listing she sees.

-- The listing screen: photo paths of one listing, for trusted members, within budget.
create function public.listing_detail(p_id uuid)
returns table (photo_paths text[])
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := public.require_trusted_viewer();
  target public.listings;
begin
  select l.* into target from public.listings l
  where l.id = p_id
    and (l.owner_id = viewer or (
      l.status = 'active'
      and public.is_trusted(l.owner_id)
      and not public.is_blocked_between(viewer, l.owner_id)
      and public.listing_open_to_me(l)));
  if target.id is null then
    return;
  end if;

  if target.owner_id <> viewer then
    perform public.spend_map_budget(viewer, 'card', array[target.id], (select s.map_daily_cards from public.app_settings s));
  end if;

  -- Only files in the owner's own folder (a listing cannot borrow another member's photos), and
  -- for other members only photos a moderator approved (T24). The owner sees her pending ones too.
  return query select
    array(select p from unnest(target.photo_paths) p
          where (storage.foldername(p))[1] = target.owner_id::text
            and (target.owner_id = viewer or public.is_photo_approved('listing-photos', p)));
end $$;

-- For the storage policy: whether the current member may read this listing photo. Only for
-- listings she opened (listing screen or map card) in the last 24 hours, so photos cannot be
-- collected faster than the budget allows, and only once a moderator approved the photo (T24).
-- Only ever answers for auth.uid().
create function public.listing_photo_open_to_me(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_trusted(auth.uid()) and exists (
    select 1 from public.listings l
    join public.map_views v on v.listing_id = l.id and v.viewer_id = auth.uid() and v.kind = 'card'
    where p_name = any (l.photo_paths)
      and (storage.foldername(p_name))[1] = l.owner_id::text
      and public.is_photo_approved('listing-photos', p_name)
      and l.status = 'active'
      and v.first_seen_at > now() - interval '24 hours'
      and public.is_trusted(l.owner_id)
      and not public.is_blocked_between(auth.uid(), l.owner_id)
      and public.listing_open_to_me(l)
  );
$$;

-- Cards (map and search) list only approved photos in the owner's folder, and count only those,
-- so a card never points at a photo other members cannot load. Stable now: it reads photo_reviews.
create or replace function public.to_listing_summary(
  l public.listings, p_age_band public.age_band, p_languages text[], p_dist double precision, p_trusted boolean
) returns public.listing_summary
language sql stable set search_path = '' as $$
  select row(l.id, l.title, l.about, l.looking_for, l.country_code, l.city,
    l.target_country_code, l.target_city, p_age_band, p_languages,
    l.has_children, l.children_count, l.children_age_bands, l.partner_children,
    l.pets, l.pet_allergy, l.smoking, l.alcohol, l.diet, l.chronotype, l.work_mode,
    l.living_arrangement, l.relocation, l.move_in, l.separate_rooms, l.expenses,
    cardinality(shown.paths),
    case when p_trusted then shown.paths end,
    case when p_trusted then l.approx_lat end,
    case when p_trusted then l.approx_lng end,
    public.distance_band(p_dist),
    l.published_at)::public.listing_summary
  from (select array(select p from unnest(l.photo_paths) p
                     where (storage.foldername(p))[1] = l.owner_id::text
                       and public.is_photo_approved('listing-photos', p)) as paths) shown;
$$;

drop policy "listing photos read" on storage.objects;
create policy "listing photos read" on storage.objects for select to authenticated using (
  bucket_id = 'listing-photos'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.listing_photo_open_to_me(name))
);

/*
 * Report and block from the listing screen, by listing id. They must not depend on the daily
 * budget: a member can always act on a listing she can see, or on one she has already blocked
 * (to report it afterwards). The owner's id is never returned.
 */
create function public.listing_owner_for_action(p_listing_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  owner uuid;
begin
  select l.owner_id into owner from public.listings l
  where l.id = p_listing_id
    and viewer is not null
    and l.owner_id <> viewer
    and (exists (select 1 from public.blocks b where b.blocker_id = viewer and b.blocked_id = l.owner_id)
      or (l.status = 'active'
        and public.is_trusted(l.owner_id)
        and not public.is_blocked_between(viewer, l.owner_id)
        and public.listing_open_to_me(l)));
  if owner is null then
    raise exception 'listing_unavailable' using errcode = 'P0002';
  end if;
  return owner;
end $$;

create function public.block_listing_owner(p_listing_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.blocks (blocker_id, blocked_id)
  values (auth.uid(), public.listing_owner_for_action(p_listing_id)) on conflict do nothing;
end $$;

create function public.report_listing(p_listing_id uuid, p_reason public.report_reason, p_details text default '')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.reports (reporter_id, reported_id, listing_id, reason, details)
  values (auth.uid(), public.listing_owner_for_action(p_listing_id), p_listing_id, p_reason, coalesce(p_details, ''));
end $$;

-- The table: owner only. Search, the map and requests read it through SECURITY DEFINER functions.
drop policy listings_select on public.listings;
create policy listings_select on public.listings for select to authenticated using (owner_id = auth.uid());

-- Search: same parameters and columns; photo paths and coordinates are always null now.
create or replace function public.search_listings(
  p_country text default null,
  p_city text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_km integer default null,
  p_age_bands public.age_band[] default null,
  p_has_children boolean default null,
  p_i_have_children boolean default null,
  p_no_pets boolean default null,
  p_no_smoking boolean default null,
  p_languages text[] default null,
  p_living public.living_arrangement[] default null,
  p_move_in public.move_in_timeline[] default null,
  p_sort text default 'newest',
  p_limit integer default 20,
  p_offset integer default 0
)
returns setof public.listing_summary
language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  radius integer := case when p_radius_km is null then null else greatest(p_radius_km, 10) end;
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 30);
  off integer := least(greatest(coalesce(p_offset, 0), 0), 600);
begin
  if p_sort not in ('newest', 'nearest', 'age') then
    raise exception 'invalid_sort' using errcode = '22023';
  end if;

  return query
  select (public.to_listing_summary(v.listing, v.owner_age_band, v.owner_languages, v.dist, false)).*
  from public.visible_listings(viewer, p_country, p_city, p_lat, p_lng, p_age_bands, p_has_children,
    p_i_have_children, p_no_pets, p_no_smoking, p_languages, p_living, p_move_in) v
  where radius is null or (v.dist is not null and v.dist <= radius)
  order by
    case when p_sort = 'nearest' then v.dist end asc nulls last,
    case when p_sort = 'age' then v.owner_age_band end asc nulls last,
    (v.listing).published_at desc,
    (v.listing).id
  limit lim offset off;
end $$;

revoke all on function public.listing_detail(uuid) from public, anon;
grant execute on function public.listing_detail(uuid) to authenticated;
revoke all on function public.listing_owner_for_action(uuid) from public, anon, authenticated;
revoke all on function public.block_listing_owner(uuid) from public, anon;
grant execute on function public.block_listing_owner(uuid) to authenticated;
revoke all on function public.report_listing(uuid, public.report_reason, text) from public, anon;
grant execute on function public.report_listing(uuid, public.report_reason, text) to authenticated;
revoke all on function public.listing_photo_open_to_me(text) from public, anon;
-- used inside the storage policy
grant execute on function public.listing_photo_open_to_me(text) to authenticated;
