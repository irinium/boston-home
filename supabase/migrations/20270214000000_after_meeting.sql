-- After the meeting: an "Is everything OK?" check-in with Report and Block, and the
-- "Met in video" trust badge with a search filter. Built on 20261231000000_meeting_attendance
-- (who joined the call, from Daily), 20261206000000_map_listings (visible_listings,
-- listing_summary), 20270202010000_listing_read_guard (approved photos only, search without
-- photo paths or coordinates) and 20270202020000_best_match (match_percent, best_match sort).

-- When a meeting was cancelled. A meeting cancelled after it started (a block, a paused
-- listing or a suspension right after the call) still took place, so its check-in stays.
alter table public.meetings add column cancelled_at timestamptz;

create function public.stamp_meeting_cancelled() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    new.cancelled_at := now();
  end if;
  return new;
end $$;
create trigger meetings_stamp_cancelled before update of status on public.meetings
  for each row execute function public.stamp_meeting_cancelled();

-- Did this meeting take place? It has started and was not cancelled before its start.
create function public.meeting_took_place(m public.meetings) returns boolean
language sql stable set search_path = '' as $$
  select m.starts_at <= now()
    and (m.status <> 'cancelled' or (m.cancelled_at is not null and m.cancelled_at >= m.starts_at));
$$;

-- ---------------------------------------------------------------------------
-- The badge. An account has met in video when both women of one of her meetings joined the
-- call (D1: real presence, from Daily's webhook via meeting_attendance), the meeting was not
-- cancelled, the other woman is not suspended and neither has blocked the other (a report
-- blocks too).
-- ---------------------------------------------------------------------------
create or replace function public.met_in_video(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meetings m
    join public.profiles other
      on other.id = case when m.owner_id = p_user then m.requester_id else m.owner_id end
    where p_user in (m.owner_id, m.requester_id)
      and m.status <> 'cancelled'
      and not other.is_suspended
      and not public.is_blocked_between(p_user, other.id)
      and public.both_joined(m.id)
  );
$$;
revoke all on function public.met_in_video(uuid) from public, anon, authenticated;
revoke all on function public.meeting_took_place(public.meetings) from public, anon, authenticated;
revoke all on function public.stamp_meeting_cancelled() from public, anon, authenticated;

-- The badge joins every listing result, as the last column of listing_summary (after
-- match_percent). Adding a column means the row is built once more, now in one place: the
-- 7-argument to_listing_summary. The 6- and 5-argument forms keep their signatures (map cards
-- use the 5-argument one) and fill the badge for trusted viewers.
alter type public.listing_summary add attribute met_in_video boolean;

create function public.to_listing_summary(
  l public.listings, p_age_band public.age_band, p_languages text[], p_dist double precision,
  p_trusted boolean, p_match integer, p_met_in_video boolean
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
    l.published_at,
    p_match,
    p_met_in_video)::public.listing_summary
  -- As in 20270202010000_listing_read_guard: only approved photos in the owner's own folder.
  from (select array(select p from unnest(l.photo_paths) p
                     where (storage.foldername(p))[1] = l.owner_id::text
                       and public.is_photo_approved('listing-photos', p)) as paths) shown;
$$;

create or replace function public.to_listing_summary(
  l public.listings, p_age_band public.age_band, p_languages text[], p_dist double precision,
  p_trusted boolean, p_match integer
) returns public.listing_summary
language sql stable set search_path = '' as $$
  select public.to_listing_summary(l, p_age_band, p_languages, p_dist, p_trusted, p_match,
    case when p_trusted then public.met_in_video(l.owner_id) end);
$$;

-- search_listings: as in 20270202010000_listing_read_guard (no photo paths or coordinates,
-- match_percent, sort 'best_match'), plus the badge for trusted viewers and the optional badge
-- filter (ignored for guests and members who are not trusted, so it cannot probe accounts).
drop function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer
);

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
  p_met_in_video boolean default null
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
    p_i_have_children, p_no_pets, p_no_smoking, p_languages, p_living, p_move_in) v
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

revoke all on function public.to_listing_summary(
  public.listings, public.age_band, text[], double precision, boolean, integer, boolean
) from public, anon, authenticated;
revoke all on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer, boolean
) from public;
grant execute on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer, boolean
) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- "Is everything OK?" after a meeting that took place, for each woman who joined the call.
-- Each woman answers once per meeting.
-- "OK" and "Block" are stored here; "Report" is not: the card goes away once her report about
-- this meeting (or about the other woman since its start) exists, so going back or a failed
-- send keeps the card.
-- ---------------------------------------------------------------------------
create type public.meeting_checkin_answer as enum ('ok', 'report', 'block');

create table public.meeting_checkins (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  answer public.meeting_checkin_answer not null,
  answered_at timestamptz not null default now(),
  primary key (meeting_id, user_id)
);
-- Read and written only through the functions below.
alter table public.meeting_checkins enable row level security;
revoke all on public.meeting_checkins from anon, authenticated;

-- The card is shown once the reserved window has ended, for up to 14 days.
create function public.checkin_days() returns integer
language sql immutable set search_path = '' as $$ select 14 $$;
revoke all on function public.checkin_days() from public, anon, authenticated;

-- My meetings that are waiting for an answer, newest first.
create function public.pending_meeting_checkins()
returns table (meeting_id uuid, request_id uuid, other_id uuid, starts_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.request_id,
    case when m.owner_id = auth.uid() then m.requester_id else m.owner_id end,
    m.starts_at
  from public.meetings m
  where auth.uid() in (m.owner_id, m.requester_id)
    and public.meeting_took_place(m)
    and public.has_joined(m.id, auth.uid())
    and m.starts_at + public.meeting_window() <= now()
    and m.starts_at > now() - make_interval(days => public.checkin_days())
    and not exists (
      select 1 from public.meeting_checkins c where c.meeting_id = m.id and c.user_id = auth.uid()
    )
    and not exists (
      select 1 from public.reports r
      where r.reporter_id = auth.uid()
        and (r.meeting_id = m.id or (r.reported_id in (m.owner_id, m.requester_id) and r.created_at >= m.starts_at))
    )
  order by m.starts_at desc
  limit 5;
$$;
revoke all on function public.pending_meeting_checkins() from public, anon, authenticated;
grant execute on function public.pending_meeting_checkins() to authenticated;

create function public.answer_meeting_checkin(p_meeting_id uuid, p_answer public.meeting_checkin_answer)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
begin
  if p_answer is null or not exists (
    select 1 from public.meetings m
    where m.id = p_meeting_id and viewer in (m.owner_id, m.requester_id)
      and public.meeting_took_place(m) and public.has_joined(m.id, viewer)
  ) then
    raise exception 'meeting_not_found' using errcode = 'P0002';
  end if;
  insert into public.meeting_checkins (meeting_id, user_id, answer)
  values (p_meeting_id, viewer, p_answer)
  on conflict (meeting_id, user_id) do update set answer = excluded.answer, answered_at = now();
end $$;
revoke all on function public.answer_meeting_checkin(uuid, public.meeting_checkin_answer) from public, anon, authenticated;
grant execute on function public.answer_meeting_checkin(uuid, public.meeting_checkin_answer) to authenticated;
