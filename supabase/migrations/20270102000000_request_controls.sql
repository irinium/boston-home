-- Who may send me requests (T16). The listing owner can allow requests only from
--   * verified members (selfie check passed, not just a profile photo),
--   * members whose own active listing point is within N km of hers (self-declared: the app
--     says so; the point must be unchanged for 7 days, so it cannot be moved next to her on the spot),
--   * members with the "met in video" badge.
-- A member who does not qualify cannot send a request, and the listing stays invisible to her
-- (search, map and the listings table), as it does for guests. Members with a pending or accepted
-- request to the listing keep seeing it.

alter table public.listings
  add column requests_verified_only boolean not null default false,
  add column requests_max_km integer check (requests_max_km between 10 and 20000),
  add column requests_met_only boolean not null default false;

grant insert (requests_verified_only, requests_max_km, requests_met_only) on public.listings to authenticated;
grant update (requests_verified_only, requests_max_km, requests_met_only) on public.listings to authenticated;

-- When the listing's point last changed. Set by the database only (no client grant).
alter table public.listings add column point_changed_at timestamptz not null default now();

create function public.track_point_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.approx_lat is distinct from old.approx_lat or new.approx_lng is distinct from old.approx_lng then
    new.point_changed_at := now();
  elsif current_user in ('authenticated', 'anon') then
    -- clients cannot reset the clock (they have no grant on the column either)
    new.point_changed_at := old.point_changed_at;
  end if;
  return new;
end $$;

-- Named to run after listings_guard, which computes the approximate point.
create trigger listings_point_changed before insert or update on public.listings
  for each row execute function public.track_point_change();

-- The "met in video" badge, decision D1: she has a meeting (not cancelled) in which both women
-- joined the call (`both_joined`, from 20261231000000_meeting_attendance), with a woman who is not
-- suspended. Callers use only met_in_video(), so a later change of the rule is made in one place.
create or replace function public.met_in_video(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meetings m
    join public.profiles other
      on other.id = case when m.owner_id = p_user then m.requester_id else m.owner_id end
    where p_user in (m.owner_id, m.requester_id)
      and m.status <> 'cancelled'
      and public.both_joined(m.id)
      and not other.is_suspended
  );
$$;

/*
 * Whether this viewer qualifies under the listing's request settings. Guests qualify only for
 * listings without restrictions. The distance uses the viewer's own (obfuscated) listing point,
 * never a point the client sends: only from an active listing whose point has not changed for
 * 7 days, so it cannot be moved next to the owner just to qualify. It is still self-declared, and
 * the settings screen says so. SECURITY DEFINER because it is used by the RLS policy on listings
 * and reads other rows of that table.
 */
create function public.request_policy_allows(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when not l.requests_verified_only and l.requests_max_km is null and not l.requests_met_only then true
    when p_viewer is null then false
    else
      (not l.requests_verified_only
        or exists (select 1 from public.profiles p where p.id = p_viewer and p.verification_status = 'verified'))
      and (not l.requests_met_only or public.met_in_video(p_viewer))
      and (l.requests_max_km is null
        or exists (
          select 1 from public.listings mine
          where mine.owner_id = p_viewer and mine.status = 'active'
            and mine.point_changed_at <= now() - interval '7 days'
            and mine.approx_lat is not null and l.approx_lat is not null
            and public.distance_km(mine.approx_lat, mine.approx_lng, l.approx_lat, l.approx_lng) <= l.requests_max_km))
  end;
$$;

-- Per-owner rules for who may see a listing and send it a request (beyond status, trust and
-- blocks): the single place for them, so a new rule changes only this function.
create function public.listing_visible_to(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.request_policy_allows(p_viewer, l);
$$;

-- A backstop on every new request, whichever function inserts it. The error is the same as for a
-- listing that does not exist, so it reveals nothing about the owner's settings.
create function public.guard_request_policy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.listing_visible_to(new.requester_id, (select l from public.listings l where l.id = new.listing_id)) then
    raise exception 'listing_unavailable' using errcode = 'P0002';
  end if;
  return new;
end $$;

create trigger connection_requests_policy before insert on public.connection_requests
  for each row execute function public.guard_request_policy();

-- For the RLS policy: whether the current member qualifies, or has a pending or accepted request
-- to the listing (a declined, withdrawn or expired one does not count). Only ever answers for
-- auth.uid(), so it reveals nothing about other members.
create function public.listing_open_to_me(l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.listing_visible_to(auth.uid(), l)
    or exists (select 1 from public.connection_requests r
      where r.listing_id = l.id and r.requester_id = auth.uid() and r.status in ('pending', 'accepted'));
$$;

create or replace function public.send_connection_request(p_listing_id uuid, p_message text default '')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  me public.profiles;
  target public.listings;
  settings public.app_settings;
  sent_today integer;
  daily_limit integer;
  new_id uuid;
begin
  if viewer is null then
    raise exception 'auth_required' using errcode = '42501';
  end if;
  select * into me from public.profiles where id = viewer;
  if not public.is_trusted(viewer) then
    raise exception 'verification_required' using errcode = '42501';
  end if;
  if me.display_name is null or me.photo_path is null then
    raise exception 'profile_incomplete' using errcode = '22023';
  end if;

  select * into target from public.listings where id = p_listing_id;
  -- The owner's rules are checked here, with the other "unavailable" reasons and before the
  -- message checks, so a member who does not qualify cannot tell the listing still exists.
  if not found or target.status <> 'active' or not public.is_trusted(target.owner_id)
     or public.is_blocked_between(viewer, target.owner_id)
     or (target.owner_id <> viewer and not public.listing_visible_to(viewer, target)) then
    raise exception 'listing_unavailable' using errcode = 'P0002';
  end if;
  if target.owner_id = viewer then
    raise exception 'own_listing' using errcode = '22023';
  end if;

  p_message := btrim(coalesce(p_message, ''));
  if char_length(p_message) > 300 then
    raise exception 'message_too_long' using errcode = '22001';
  end if;
  if public.contains_contact_info(p_message) then
    raise exception 'contact_info_not_allowed' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.connection_requests
    where listing_id = p_listing_id and requester_id = viewer and status in ('pending', 'accepted')
  ) then
    raise exception 'request_exists' using errcode = '23505';
  end if;

  select * into settings from public.app_settings;
  daily_limit := case
    when me.created_at > now() - make_interval(days => settings.new_account_days)
      then settings.new_account_daily_requests
    else settings.daily_requests
  end;
  select count(*) into sent_today from public.connection_requests
  where requester_id = viewer and created_at > now() - interval '24 hours';
  if sent_today >= daily_limit then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  new_id := gen_random_uuid();
  if settings.paid_requests_enabled then
    -- serialize concurrent spends by the same user
    perform pg_advisory_xact_lock(hashtext('credits:' || viewer::text));
    if public.credit_balance(viewer) < 1 then
      raise exception 'insufficient_credits' using errcode = '53000';
    end if;
    insert into public.credit_ledger (user_id, delta, reason, ref_id)
    values (viewer, -1, 'request_sent', new_id);
  end if;

  insert into public.connection_requests (id, listing_id, owner_id, requester_id, message)
  values (new_id, p_listing_id, target.owner_id, viewer, p_message);
  return new_id;
end $$;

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

revoke all on function public.met_in_video(uuid) from public, anon, authenticated;
revoke all on function public.track_point_change() from public, anon, authenticated;
revoke all on function public.listing_visible_to(uuid, public.listings) from public, anon, authenticated;
-- Not granted: with any viewer id it would reveal other members' verification and location.
revoke all on function public.request_policy_allows(uuid, public.listings) from public, anon, authenticated;
revoke all on function public.listing_open_to_me(public.listings) from public, anon;
-- used inside the listings RLS policy
grant execute on function public.listing_open_to_me(public.listings) to authenticated;
revoke all on function public.guard_request_policy() from public, anon, authenticated;
