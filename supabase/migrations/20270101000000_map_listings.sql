-- Map of listings, and one shared visibility rule for search and the map.
--
--   * visible_listings: the single place that decides which listings a viewer may see and how
--     the search filters apply. search_listings (replaced here, same signature and behaviour)
--     and the map functions both read from it, so a new safety rule cannot reach one and miss
--     the other.
--   * map_listings: approximate points only (id and coordinates, no text, no photos) inside the
--     visible box, widened to at least 10 km on each side. Trusted members only.
--   * map_listing_cards: the cards behind up to 20 points, for the detail screen and for groups.
--   * Both map functions spend a per-member rolling 24-hour budget of distinct listings (see
--     app_settings), so tiling the map cannot copy the whole base. Over budget: `rate_limited`.

-- ---------------------------------------------------------------------------
-- Budget settings (product decision; change with an update of app_settings)
-- ---------------------------------------------------------------------------

alter table public.app_settings
  add column map_daily_points integer not null default 2000 check (map_daily_points >= 0),
  add column map_daily_cards integer not null default 100 check (map_daily_cards >= 0);

-- Which listings each member received from the map in the last 24 hours. Clients have no access.
create table public.map_views (
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('point', 'card')),
  listing_id uuid not null references public.listings (id) on delete cascade,
  first_seen_at timestamptz not null default now(),
  primary key (viewer_id, kind, listing_id)
);
alter table public.map_views enable row level security;
revoke all on public.map_views from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Shared visibility and filters
-- ---------------------------------------------------------------------------

-- One search result row. search_listings and map_listing_cards both return it.
create type public.listing_summary as (
  id uuid,
  title text,
  about text,
  looking_for text,
  country_code text,
  city text,
  target_country_code text,
  target_city text,
  age_band public.age_band,
  languages text[],
  has_children boolean,
  children_count smallint,
  children_age_bands text[],
  partner_children public.partner_children_pref,
  pets text[],
  pet_allergy boolean,
  smoking public.smoking_pref,
  alcohol public.alcohol_pref,
  diet public.diet_pref,
  chronotype public.chronotype,
  work_mode public.work_mode,
  living_arrangement public.living_arrangement,
  relocation public.relocation_pref,
  move_in public.move_in_timeline,
  separate_rooms boolean,
  expenses public.expenses_pref,
  photo_count integer,
  photo_paths text[],
  approx_lat double precision,
  approx_lng double precision,
  distance_band text,
  published_at timestamptz
);

create function public.distance_band(p_km double precision) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_km is null then null
    when p_km < 10 then 'lt_10'
    when p_km < 25 then '10_25'
    when p_km < 50 then '25_50'
    when p_km < 100 then '50_100'
    else '100_plus'
  end;
$$;

/*
 * Listings the viewer may see, with the search filters applied, plus the distance from
 * (p_lat, p_lng). Visibility: active, owner trusted, not the viewer's own, no block either way.
 * The optional box (p_south..p_east, west > east crossing the antimeridian, p_all_lng for every
 * longitude) also drops listings without a point. Not granted to clients.
 */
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
  p_all_lng boolean default false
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
    and (p_languages is null or p.languages && p_languages)
    and (p_living is null or l.living_arrangement = any (p_living))
    and (p_move_in is null or l.move_in = any (p_move_in));
$$;

-- A result row. Photos and coordinates only for trusted viewers; distance only as a band.
create function public.to_listing_summary(
  l public.listings, p_age_band public.age_band, p_languages text[], p_dist double precision, p_trusted boolean
) returns public.listing_summary
language sql immutable set search_path = '' as $$
  select row(l.id, l.title, l.about, l.looking_for, l.country_code, l.city,
    l.target_country_code, l.target_city, p_age_band, p_languages,
    l.has_children, l.children_count, l.children_age_bands, l.partner_children,
    l.pets, l.pet_allergy, l.smoking, l.alcohol, l.diet, l.chronotype, l.work_mode,
    l.living_arrangement, l.relocation, l.move_in, l.separate_rooms, l.expenses,
    cardinality(l.photo_paths),
    case when p_trusted then l.photo_paths end,
    case when p_trusted then l.approx_lat end,
    case when p_trusted then l.approx_lng end,
    public.distance_band(p_dist),
    l.published_at)::public.listing_summary;
$$;

-- ---------------------------------------------------------------------------
-- search_listings, now on the shared rule (same parameters, columns and behaviour)
-- ---------------------------------------------------------------------------

drop function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer
);

-- Guests (and accounts that are not trusted yet) get the "showcase": text and conditions, but no
-- photos and no coordinates. Trusted members also get photo paths and approximate coordinates.
-- Distances are returned as bands, the radius is at least 10 km and paging is capped,
-- so narrow filters cannot pinpoint a person and the base cannot be bulk-downloaded.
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
  p_offset integer default 0
)
returns setof public.listing_summary
language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  trusted boolean := public.is_trusted(auth.uid());
  radius integer := case when p_radius_km is null then null else greatest(p_radius_km, 10) end;
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 30);
  off integer := least(greatest(coalesce(p_offset, 0), 0), 600);
begin
  if p_sort not in ('newest', 'nearest', 'age') then
    raise exception 'invalid_sort' using errcode = '22023';
  end if;

  return query
  select (public.to_listing_summary(v.listing, v.owner_age_band, v.owner_languages, v.dist, trusted)).*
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

-- ---------------------------------------------------------------------------
-- Map
-- ---------------------------------------------------------------------------

/*
 * Records that the viewer received these listings, and refuses with `rate_limited` when that
 * would take her past p_budget distinct listings within 24 hours of first seeing each one.
 * A listing seen again inside the window costs nothing. The lock serialises one viewer's calls.
 */
create function public.spend_map_budget(p_viewer uuid, p_kind text, p_ids uuid[], p_budget integer)
returns void
language plpgsql set search_path = '' as $$
declare
  used integer;
  fresh integer;
begin
  perform pg_advisory_xact_lock(hashtext('map_views'), hashtext(p_viewer::text));
  delete from public.map_views
  where viewer_id = p_viewer and kind = p_kind and first_seen_at < now() - interval '24 hours';
  select count(*) into used from public.map_views where viewer_id = p_viewer and kind = p_kind;
  select count(distinct i) into fresh from unnest(p_ids) i
  where not exists (select 1 from public.map_views v
    where v.viewer_id = p_viewer and v.kind = p_kind and v.listing_id = i);
  if fresh > 0 and used + fresh > p_budget then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  insert into public.map_views (viewer_id, kind, listing_id)
  select p_viewer, p_kind, i from unnest(p_ids) i
  on conflict do nothing;
end $$;

create function public.require_trusted_viewer() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_trusted(auth.uid()) then
    raise exception 'verification_required' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

/*
 * Approximate points (id and the stored, obfuscated coordinates) inside the box, for trusted
 * members. The box is widened to at least 10 km on each side around its centre, so a tiny box
 * cannot test whether a listing sits on one street; a radius filter is at least 10 km too.
 * At most 200 points per call, and each one counts against map_daily_points.
 */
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
  p_limit integer default 200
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
      half_lng >= 180) v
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

/*
 * The cards behind up to 20 map points, with distance bands from (p_lat, p_lng). Listings the
 * viewer may no longer see are left out. Each card counts against map_daily_cards.
 */
create function public.map_listing_cards(
  p_ids uuid[],
  p_lat double precision default null,
  p_lng double precision default null
)
returns setof public.listing_summary
language plpgsql volatile security definer set search_path = '' as $$
declare
  viewer uuid := public.require_trusted_viewer();
  found_ids uuid[];
begin
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 20 then
    raise exception 'invalid_ids' using errcode = '22023';
  end if;

  select array_agg((v.listing).id) into found_ids
  from public.visible_listings(viewer, p_lat => p_lat, p_lng => p_lng) v
  where (v.listing).id = any (p_ids);

  perform public.spend_map_budget(viewer, 'card', coalesce(found_ids, '{}'),
    (select s.map_daily_cards from public.app_settings s));

  return query
  select (public.to_listing_summary(v.listing, v.owner_age_band, v.owner_languages, v.dist, true)).*
  from public.visible_listings(viewer, p_lat => p_lat, p_lng => p_lng) v
  where (v.listing).id = any (coalesce(found_ids, '{}'))
  order by (v.listing).published_at desc, (v.listing).id;
end $$;

-- Map queries filter active listings by their approximate point.
create index listings_active_point on public.listings (approx_lat, approx_lng) where status = 'active';

-- ---------------------------------------------------------------------------
-- Grants (PostgreSQL grants EXECUTE to PUBLIC by default)
-- ---------------------------------------------------------------------------

revoke all on function public.distance_band(double precision) from public, anon, authenticated;
revoke all on function public.visible_listings(
  uuid, text, text, double precision, double precision, public.age_band[], boolean, boolean, boolean,
  boolean, text[], public.living_arrangement[], public.move_in_timeline[], double precision,
  double precision, double precision, double precision, boolean
) from public, anon, authenticated;
revoke all on function public.to_listing_summary(public.listings, public.age_band, text[], double precision, boolean)
  from public, anon, authenticated;
revoke all on function public.spend_map_budget(uuid, text, uuid[], integer) from public, anon, authenticated;
revoke all on function public.require_trusted_viewer() from public, anon, authenticated;

revoke all on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer
) from public;
grant execute on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer
) to anon, authenticated;

revoke all on function public.map_listings(
  double precision, double precision, double precision, double precision, text, double precision,
  double precision, integer, public.age_band[], boolean, boolean, boolean, boolean, text[],
  public.living_arrangement[], public.move_in_timeline[], integer
) from public, anon;
grant execute on function public.map_listings(
  double precision, double precision, double precision, double precision, text, double precision,
  double precision, integer, public.age_band[], boolean, boolean, boolean, boolean, text[],
  public.living_arrangement[], public.move_in_timeline[], integer
) to authenticated;

revoke all on function public.map_listing_cards(uuid[], double precision, double precision) from public, anon;
grant execute on function public.map_listing_cards(uuid[], double precision, double precision) to authenticated;
