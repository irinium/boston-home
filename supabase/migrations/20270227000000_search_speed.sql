-- T85: search was the bottleneck under load (load test on the runner: search p95 8.5-10 s, and
-- most failed requests were search timeouts). Same results, less work per row:
--
-- * visible_listings called six security definer functions for every active listing (is_trusted,
--   is_blocked_between, and listing_visible_to with request_policy_allows, has_listing_consent and
--   hidden_by_country). Such functions are never inlined: each call is planned on its own and
--   switches search_path. The trust, block and consent checks are now joins and EXISTS in the
--   query itself; request_policy_allows and hidden_by_country are called only for listings with
--   request rules or hidden countries. visible_listings is not callable by clients (revoked) and
--   runs inside the security definer callers search_listings and map_listings, so it reads the
--   same rows as before.
-- * search_listings built the summary (with its photo lookup), the match score and "met in video"
--   for every visible listing, then sorted and kept one page. Now it sorts and pages first and
--   builds those for the page only. The score is computed for every row only when sorting by best
--   match, "met in video" only when that filter is on.
--
-- Bodies are those of 20270226000000_children_age_bands with only these changes. Signatures are
-- unchanged, so create or replace keeps the grants.

create or replace function public.visible_listings(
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
  cross join public.app_settings s
  where l.status = 'active'
    -- is_trusted(l.owner_id), inline (p is the owner's profile; app_settings has exactly one row)
    and not p.is_suspended
    and (p.verification_status = 'verified' or not s.selfie_verification_required)
    -- is_blocked_between(p_viewer, l.owner_id), inline
    and (p_viewer is null or (l.owner_id <> p_viewer and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = p_viewer and b.blocked_id = l.owner_id)
         or (b.blocker_id = l.owner_id and b.blocked_id = p_viewer))))
    -- listing_visible_to(p_viewer, l): the same three checks. The two that depend on the viewer
    -- are called only for a listing with request rules or hidden countries (most have neither);
    -- for the others they returned true before.
    and case
      when not l.requests_verified_only and l.requests_max_km is null and not l.requests_met_only then true
      else public.request_policy_allows(p_viewer, l) end
    and exists (select 1 from public.listing_consents c where c.user_id = l.owner_id and c.withdrawn_at is null)
    and case
      when cardinality(l.hidden_in_countries) = 0 then true
      else not public.hidden_by_country(p_viewer, l) end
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
  with page as (
    select v.listing, v.owner_age_band, v.owner_languages, v.dist,
      case when p_sort = 'best_match' then public.match_score(mine, v.listing) end as sort_score
    from public.visible_listings(viewer, p_country, p_city, p_lat, p_lng, p_age_bands, p_has_children,
      p_i_have_children, p_no_pets, p_no_smoking, p_languages, p_living, p_move_in,
        p_child_ages => p_child_ages, p_max_children => p_max_children) v
    where (radius is null or (v.dist is not null and v.dist <= radius))
      -- "met in video" is looked up per row only when that filter is on; for a guest it is
      -- unknown (null) and passes, as before
      and case when p_met_in_video is true
        then (case when trusted then public.met_in_video((v.listing).owner_id) end) is not false
        else true end
    order by
      sort_score desc nulls last,
      case when p_sort = 'nearest' then v.dist end asc nulls last,
      case when p_sort = 'age' then v.owner_age_band end asc nulls last,
      (v.listing).published_at desc,
      (v.listing).id
    limit lim offset off
  )
  -- the summary, the score and "met in video" for the page only
  select (public.to_listing_summary(pg.listing, pg.owner_age_band, pg.owner_languages, pg.dist, false,
    public.match_score(mine, pg.listing),
    case when trusted then public.met_in_video((pg.listing).owner_id) end)).*
  from page pg
  order by
    pg.sort_score desc nulls last,
    case when p_sort = 'nearest' then pg.dist end asc nulls last,
    case when p_sort = 'age' then pg.owner_age_band end asc nulls last,
    (pg.listing).published_at desc,
    (pg.listing).id;
end $$;
