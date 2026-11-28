-- Who may send me requests (T16). The listing owner can allow requests only from
--   * verified members (selfie check passed, not just a profile photo),
--   * members whose own listing point is within N km of hers,
--   * members with the "met in video" badge.
-- A member who does not qualify cannot send a request, and the listing stays invisible to her
-- (search, map and the listings table), as it does for guests. Members who already have a
-- request to the listing keep seeing it.

alter table public.listings
  add column requests_verified_only boolean not null default false,
  add column requests_max_km integer check (requests_max_km between 10 and 20000),
  add column requests_met_only boolean not null default false;

grant insert (requests_verified_only, requests_max_km, requests_met_only) on public.listings to authenticated;
grant update (requests_verified_only, requests_max_km, requests_met_only) on public.listings to authenticated;

-- The "met in video" badge. Same rule as meeting_cost: a meeting counts as met 12 hours after
-- its start. D1 may change it to "both joined the call"; this is the one place to change.
create function public.has_met_in_video(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meetings m
    where (m.owner_id = p_user or m.requester_id = p_user)
      and (m.status = 'completed' or (m.status = 'scheduled' and m.starts_at < now() - interval '12 hours'))
  );
$$;

/*
 * Whether this viewer qualifies under the listing's request settings. Guests qualify only for
 * listings without restrictions. The distance uses the viewer's own (obfuscated) listing point,
 * never a point the client sends, so it cannot be faked. SECURITY DEFINER because it is used by
 * the RLS policy on listings and reads other rows of that table.
 */
create function public.request_policy_allows(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when not l.requests_verified_only and l.requests_max_km is null and not l.requests_met_only then true
    when p_viewer is null then false
    else
      (not l.requests_verified_only
        or exists (select 1 from public.profiles p where p.id = p_viewer and p.verification_status = 'verified'))
      and (not l.requests_met_only or public.has_met_in_video(p_viewer))
      and (l.requests_max_km is null
        or exists (
          select 1 from public.listings mine
          where mine.owner_id = p_viewer and mine.approx_lat is not null and l.approx_lat is not null
            and public.distance_km(mine.approx_lat, mine.approx_lng, l.approx_lat, l.approx_lng) <= l.requests_max_km))
  end;
$$;

-- Enforced on every new request, whichever function inserts it. The error is the same as for a
-- listing that does not exist, so it reveals nothing about the owner's settings.
create function public.guard_request_policy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.request_policy_allows(new.requester_id, (select l from public.listings l where l.id = new.listing_id)) then
    raise exception 'listing_unavailable' using errcode = 'P0002';
  end if;
  return new;
end $$;

create trigger connection_requests_policy before insert on public.connection_requests
  for each row execute function public.guard_request_policy();

-- For the RLS policy: whether the current member qualifies, or already has a request to the
-- listing. Only ever answers for auth.uid(), so it reveals nothing about other members.
create function public.listing_open_to_me(l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.request_policy_allows(auth.uid(), l)
    or exists (select 1 from public.connection_requests r where r.listing_id = l.id and r.requester_id = auth.uid());
$$;

-- Members who do not qualify do not see the listing row either.
drop policy listings_select on public.listings;
create policy listings_select on public.listings for select to authenticated using (
  owner_id = auth.uid()
  or (
    status = 'active'
    and public.is_trusted(auth.uid())
    and public.is_trusted(owner_id)
    and not public.is_blocked_between(auth.uid(), owner_id)
    and public.listing_open_to_me(listings)
  )
);

-- Search and the map read visible_listings; add the same rule there.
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
    and public.request_policy_allows(p_viewer, l)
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

revoke all on function public.has_met_in_video(uuid) from public, anon, authenticated;
-- Not granted: with any viewer id it would reveal other members' verification and location.
revoke all on function public.request_policy_allows(uuid, public.listings) from public, anon, authenticated;
revoke all on function public.listing_open_to_me(public.listings) from public, anon;
-- used inside the listings RLS policy
grant execute on function public.listing_open_to_me(public.listings) to authenticated;
revoke all on function public.guard_request_policy() from public, anon, authenticated;
