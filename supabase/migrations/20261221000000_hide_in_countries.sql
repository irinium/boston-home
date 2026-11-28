-- Hide my listing in my country (T21). An owner can hide her listing from searchers located in
-- chosen countries, where households like hers may be persecuted.
--
-- Where a searcher is located: the country of her own listing, and the country of the network
-- request (the `cf-ipcountry` header that Supabase's edge passes to PostgREST), when present.
-- If either is a hidden country, or neither is known (guests, members without a listing, no
-- header), the listing is hidden: when in doubt, protect the owner. A VPN can still evade the
-- network check, so the app tells owners this lowers the risk but does not remove it.
--
-- This also introduces listing_visible_to(viewer, listing): the single place for per-owner
-- visibility rules, so the next rule changes one function instead of search, the map, the RLS
-- policy and the request trigger.

create function public.valid_country_codes(p_codes text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(p_codes) <= 30
    and not exists (select 1 from unnest(p_codes) c where c is null or c !~ '^[A-Z]{2}$');
$$;

alter table public.listings
  add column hidden_in_countries text[] not null default '{}'
  check (public.valid_country_codes(hidden_in_countries));

grant insert (hidden_in_countries) on public.listings to authenticated;
grant update (hidden_in_countries) on public.listings to authenticated;

-- The searcher's known countries: her listing's country and the request's network country.
create function public.viewer_countries(p_viewer uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    (select upper(l.country_code) from public.listings l where l.owner_id = p_viewer),
    nullif(upper(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'cf-ipcountry'), 'XX')
  ], null);
$$;

create function public.hidden_by_country(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select cardinality(l.hidden_in_countries) > 0
    and (cardinality(public.viewer_countries(p_viewer)) = 0
      or public.viewer_countries(p_viewer) && l.hidden_in_countries);
$$;

-- Per-owner rules for who may see a listing (beyond status, trust and blocks).
create function public.listing_visible_to(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.request_policy_allows(p_viewer, l) and not public.hidden_by_country(p_viewer, l);
$$;

-- RLS: the country rule applies even to members who already sent a request (safety first).
create or replace function public.listing_open_to_me(l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.hidden_by_country(auth.uid(), l)
    and (public.request_policy_allows(auth.uid(), l)
      or exists (select 1 from public.connection_requests r where r.listing_id = l.id and r.requester_id = auth.uid()));
$$;

-- New requests: the same rules as visibility.
create or replace function public.guard_request_policy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.listing_visible_to(new.requester_id, (select l from public.listings l where l.id = new.listing_id)) then
    raise exception 'listing_unavailable' using errcode = 'P0002';
  end if;
  return new;
end $$;

-- Search and the map.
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
    and (p_languages is null or p.languages && p_languages)
    and (p_living is null or l.living_arrangement = any (p_living))
    and (p_move_in is null or l.move_in = any (p_move_in));
$$;

revoke all on function public.viewer_countries(uuid) from public, anon, authenticated;
revoke all on function public.hidden_by_country(uuid, public.listings) from public, anon, authenticated;
revoke all on function public.listing_visible_to(uuid, public.listings) from public, anon, authenticated;
-- used in the listings check constraint
grant execute on function public.valid_country_codes(text[]) to authenticated;
