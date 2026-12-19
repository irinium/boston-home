-- T73: children's ages in finer bands, and two search filters about children.
--
-- * Age bands of her children become 0-3, 4-6, 7-12 and 13-17 (were 0-3, 4-11, 12-17). Existing
--   listings move over without losing a child: 4-11 becomes 4-6 and 7-12 (she can untick one), and
--   12-17 becomes 13-17 (a 12-year-old is 13 within the year).
-- * Search and the map get two optional filters: p_child_ages (listings with a child in one of
--   these bands) and p_max_children (listings with at most this many children). Null means
--   "doesn't matter". visible_listings, search_listings and map_listings are dropped and created
--   again with the two parameters at the end; the bodies are those of their latest versions
--   (20270222000000_language_filter_keeps_unset, 20270214000000_after_meeting and
--   20261206000000_map_listings) with only the new conditions added.

-- Maps the old bands to the new ones. Builds already installed (TestFlight) still send 4_11 and
-- 12_17 until she updates, so a trigger maps them on every write too; without it the check below
-- would refuse her Publish and silently drop her draft autosave. Remove it once old builds are gone.
create function public.map_old_child_age_bands(p_bands text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array(
    select b from (
      select distinct b from unnest(p_bands) old,
        lateral unnest(case old when '4_11' then array['4_6', '7_12'] when '12_17' then array['13_17'] else array[old] end) b
    ) n
    order by array_position(array['0_3', '4_6', '7_12', '13_17'], b)), '{}');
$$;
revoke all on function public.map_old_child_age_bands(text[]) from public, anon, authenticated;

-- security definer: it runs on members' own writes and calls the helper above, which they may not execute.
create function public.listings_map_old_child_age_bands() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.children_age_bands && array['4_11', '12_17'] then
    new.children_age_bands := public.map_old_child_age_bands(new.children_age_bands);
  end if;
  return new;
end $$;
revoke all on function public.listings_map_old_child_age_bands() from public, anon, authenticated;

alter table public.listings drop constraint listings_children_age_bands_check;
update public.listings set children_age_bands = public.map_old_child_age_bands(children_age_bands)
where children_age_bands && array['4_11', '12_17'];
create trigger listings_map_old_child_age_bands
  before insert or update of children_age_bands on public.listings
  for each row execute function public.listings_map_old_child_age_bands();
alter table public.listings add constraint listings_children_age_bands_check
  check (children_age_bands <@ array['0_3', '4_6', '7_12', '13_17']::text[]);

-- ---------------------------------------------------------------------------
-- Search and map: the same functions with two more filters
-- ---------------------------------------------------------------------------

drop function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer, boolean
);
drop function public.map_listings(
  double precision, double precision, double precision, double precision, text, double precision,
  double precision, integer, public.age_band[], boolean, boolean, boolean, boolean, text[],
  public.living_arrangement[], public.move_in_timeline[], integer
);
drop function public.visible_listings(
  uuid, text, text, double precision, double precision, public.age_band[], boolean, boolean, boolean,
  boolean, text[], public.living_arrangement[], public.move_in_timeline[], double precision,
  double precision, double precision, double precision, boolean
);

create function public.visible_listings(
  p_viewer uuid,
  p_country text default null,
  p_city text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_age_bands public.age_band[] default null,
  p_has_children boolean default null,
  p_i_have_children boolean default null,
  p_no_pets boolean default null,
  p_no_smoking boolean default null,
  p_languages text[] default null,
  p_living public.living_arrangement[] default null,
  p_move_in public.move_in_timeline[] default null,
  p_south double precision default null,
  p_west double precision default null,
  p_north double precision default null,
  p_east double precision default null,
  p_all_lng boolean default false,
  p_child_ages text[] default null,
  p_max_children integer default null
)
returns table (listing public.listings, owner_age_band public.age_band, owner_languages text[], dist double precision)
language sql stable set search_path = '' as $$
  select l, p.age_band, p.languages,
    case when p_lat is not null and p_lng is not null and l.approx_lat is not null
      then public.distance_km(p_lat, p_lng, l.approx_lat, l.approx_lng) end
  from public.listings l
  join public.profiles p on p.id = l.owner_id
  where l.status = 'active'
    and public.is_trusted(l.owner_id)
    and (p_viewer is null or (l.owner_id <> p_viewer and not public.is_blocked_between(p_viewer, l.owner_id)))
    and public.listing_visible_to(p_viewer, l)
    and (p_south is null or (
      l.approx_lat between p_south and p_north
      and l.approx_lng is not null
      and (p_all_lng
        or (p_west <= p_east and l.approx_lng between p_west and p_east)
        or (p_west > p_east and (l.approx_lng >= p_west or l.approx_lng <= p_east)))))
    and (p_country is null or l.country_code = upper(p_country) or l.target_country_code = upper(p_country))
    and (p_city is null or lower(l.city) = lower(p_city) or lower(l.target_city) = lower(p_city))
    and (p_age_bands is null or p.age_band = any (p_age_bands))
    and (p_has_children is null or l.has_children = p_has_children)
    and (p_i_have_children is not true or l.partner_children in ('welcome', 'any'))
    and (p_no_pets is not true or cardinality(l.pets) = 0)
    and (p_no_smoking is not true or l.smoking = 'no')
    and (p_languages is null or p.languages && p_languages
      or ('none' = any (p_languages) and cardinality(p.languages) = 0))
    and (p_living is null or l.living_arrangement = any (p_living))
    and (p_move_in is null or l.move_in = any (p_move_in))
    -- T73: a child in one of the chosen age bands; at most this many children
    and (p_child_ages is null or l.children_age_bands && p_child_ages)
    and (p_max_children is null or l.children_count <= p_max_children);
$$;

create function public.search_listings(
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
  p_offset integer default 0,
  p_met_in_video boolean default null,
  p_child_ages text[] default null,
  p_max_children integer default null
)
returns setof public.listing_summary
language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  trusted boolean := public.is_trusted(auth.uid());
  radius integer := case when p_radius_km is null then null else greatest(p_radius_km, 10) end;
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 30);
  off integer := least(greatest(coalesce(p_offset, 0), 0), 600);
  mine public.listings;
begin
  if p_sort not in ('newest', 'nearest', 'age', 'best_match') then
    raise exception 'invalid_sort' using errcode = '22023';
  end if;

  -- The searcher's own listing, whatever its status: a draft still says what she is like.
  select l.* into mine from public.listings l where l.owner_id = viewer;

  return query
  select (public.to_listing_summary(v.listing, v.owner_age_band, v.owner_languages, v.dist, false, m.score,
    b.met)).*
  from public.visible_listings(viewer, p_country, p_city, p_lat, p_lng, p_age_bands, p_has_children,
    p_i_have_children, p_no_pets, p_no_smoking, p_languages, p_living, p_move_in,
      p_child_ages => p_child_ages, p_max_children => p_max_children) v
  cross join lateral (select public.match_score(mine, v.listing) as score) m
  cross join lateral (select case when trusted then public.met_in_video((v.listing).owner_id) end as met) b
  where (radius is null or (v.dist is not null and v.dist <= radius))
    and (p_met_in_video is not true or b.met is not false)
  order by
    case when p_sort = 'best_match' then m.score end desc nulls last,
    case when p_sort = 'nearest' then v.dist end asc nulls last,
    case when p_sort = 'age' then v.owner_age_band end asc nulls last,
    (v.listing).published_at desc,
    (v.listing).id
  limit lim offset off;
end $$;

create function public.map_listings(
  p_south double precision,
  p_west double precision,
  p_north double precision,
  p_east double precision,
  p_country text default null,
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
  p_limit integer default 200,
  p_child_ages text[] default null,
  p_max_children integer default null
)
returns table (id uuid, approx_lat double precision, approx_lng double precision)
language plpgsql volatile security definer set search_path = '' as $$
declare
  viewer uuid := public.require_trusted_viewer();
  -- 5 km in degrees of latitude: half of the 10 km minimum box side.
  min_half_lat constant double precision := 0.045;
  radius integer := case when p_radius_km is null then null else greatest(p_radius_km, 10) end;
  lim integer := least(greatest(coalesce(p_limit, 200), 1), 200);
  center_lat double precision;
  center_lng double precision;
  half_lat double precision;
  half_lng double precision;
  span_lng double precision;
  ids uuid[];
begin
  if p_south is null or p_west is null or p_north is null or p_east is null
     or p_south < -90 or p_north > 90 or p_south > p_north
     or p_west < -180 or p_west > 180 or p_east < -180 or p_east > 180 then
    raise exception 'invalid_bounds' using errcode = '22023';
  end if;

  -- Widen the box around its centre. A box with west > east crosses the antimeridian.
  span_lng := case when p_west <= p_east then p_east - p_west else p_east + 360 - p_west end;
  center_lat := (p_south + p_north) / 2;
  center_lng := p_west + span_lng / 2;
  half_lat := greatest((p_north - p_south) / 2, min_half_lat);
  half_lng := greatest(span_lng / 2, min_half_lat / greatest(cos(radians(center_lat)), 0.01));

  select array_agg(r.id order by r.published_at desc, r.id) into ids
  from (
    select (v.listing).id, (v.listing).published_at
    from public.visible_listings(viewer, p_country, null, p_lat, p_lng, p_age_bands, p_has_children,
      p_i_have_children, p_no_pets, p_no_smoking, p_languages, p_living, p_move_in,
      greatest(center_lat - half_lat, -90), mod((center_lng - half_lng + 540)::numeric, 360)::double precision - 180,
      least(center_lat + half_lat, 90), mod((center_lng + half_lng + 540)::numeric, 360)::double precision - 180,
      half_lng >= 180,
      p_child_ages => p_child_ages, p_max_children => p_max_children) v
    where radius is null or (v.dist is not null and v.dist <= radius)
    order by (v.listing).published_at desc, (v.listing).id
    limit lim
  ) r;

  perform public.spend_map_budget(viewer, 'point', coalesce(ids, '{}'),
    (select s.map_daily_points from public.app_settings s));

  return query
  select l.id, l.approx_lat, l.approx_lng
  from unnest(coalesce(ids, '{}')) with ordinality u(lid, n)
  join public.listings l on l.id = u.lid
  order by u.n;
end $$;

revoke all on function public.visible_listings(
  uuid, text, text, double precision, double precision, public.age_band[], boolean, boolean, boolean,
  boolean, text[], public.living_arrangement[], public.move_in_timeline[], double precision,
  double precision, double precision, double precision, boolean, text[], integer
) from public, anon, authenticated;
revoke all on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer, boolean, text[], integer
) from public;
grant execute on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer, boolean, text[], integer
) to anon, authenticated;
revoke all on function public.map_listings(
  double precision, double precision, double precision, double precision, text, double precision,
  double precision, integer, public.age_band[], boolean, boolean, boolean, boolean, text[],
  public.living_arrangement[], public.move_in_timeline[], integer, text[], integer
) from public, anon;
grant execute on function public.map_listings(
  double precision, double precision, double precision, double precision, text, double precision,
  double precision, integer, public.age_band[], boolean, boolean, boolean, boolean, text[],
  public.living_arrangement[], public.move_in_timeline[], integer, text[], integer
) to authenticated;
