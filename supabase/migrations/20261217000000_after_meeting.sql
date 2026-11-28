-- After the meeting: an "Is everything OK?" check-in with Report and Block, and the
-- "Met in video" trust badge with a search filter.

-- ---------------------------------------------------------------------------
-- The badge. An account has met in video when one of her meetings counts as met with a
-- woman who is not suspended. "Met" uses the same rule as meeting_cost: the meeting is
-- completed, or it started more than 12 hours ago. Decision D1 (whether both must have
-- joined the call) changes only this function.
-- ---------------------------------------------------------------------------
create function public.met_in_video(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meetings m
    join public.profiles other
      on other.id = case when m.owner_id = p_user then m.requester_id else m.owner_id end
    where p_user in (m.owner_id, m.requester_id)
      and (m.status = 'completed' or (m.status = 'scheduled' and m.starts_at < now() - interval '12 hours'))
      and not other.is_suspended
  );
$$;
revoke all on function public.met_in_video(uuid) from public, anon, authenticated;

-- search_listings: as before, plus the owner's badge (trusted viewers only) and an optional
-- filter for it. Dropped and created again because the result columns change.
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
returns table (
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
  published_at timestamptz,
  met_in_video boolean
)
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
  with base as (
    select l.*, p.age_band as owner_age_band, p.languages as owner_languages,
      public.met_in_video(l.owner_id) as owner_met,
      case when p_lat is not null and p_lng is not null and l.approx_lat is not null
        then public.distance_km(p_lat, p_lng, l.approx_lat, l.approx_lng) end as dist
    from public.listings l
    join public.profiles p on p.id = l.owner_id
    where l.status = 'active'
      and public.is_trusted(l.owner_id)
      and (viewer is null or (l.owner_id <> viewer and not public.is_blocked_between(viewer, l.owner_id)))
      and (p_country is null or l.country_code = upper(p_country) or l.target_country_code = upper(p_country))
      and (p_city is null or lower(l.city) = lower(p_city) or lower(l.target_city) = lower(p_city))
      and (p_age_bands is null or p.age_band = any (p_age_bands))
      and (p_has_children is null or l.has_children = p_has_children)
      and (p_i_have_children is not true or l.partner_children in ('welcome', 'any'))
      and (p_no_pets is not true or cardinality(l.pets) = 0)
      and (p_no_smoking is not true or l.smoking = 'no')
      and (p_languages is null or p.languages && p_languages)
      and (p_living is null or l.living_arrangement = any (p_living))
      and (p_move_in is null or l.move_in = any (p_move_in))
  )
  select b.id, b.title, b.about, b.looking_for, b.country_code, b.city,
    b.target_country_code, b.target_city, b.owner_age_band, b.owner_languages,
    b.has_children, b.children_count, b.children_age_bands, b.partner_children,
    b.pets, b.pet_allergy, b.smoking, b.alcohol, b.diet, b.chronotype, b.work_mode,
    b.living_arrangement, b.relocation, b.move_in, b.separate_rooms, b.expenses,
    cardinality(b.photo_paths),
    case when trusted then b.photo_paths end,
    case when trusted then b.approx_lat end,
    case when trusted then b.approx_lng end,
    case
      when b.dist is null then null
      when b.dist < 10 then 'lt_10'
      when b.dist < 25 then '10_25'
      when b.dist < 50 then '25_50'
      when b.dist < 100 then '50_100'
      else '100_plus'
    end,
    b.published_at,
    case when trusted then b.owner_met end
  from base b
  where (radius is null or (b.dist is not null and b.dist <= radius))
    -- The badge and its filter are for trusted members only, like photos.
    and (p_met_in_video is not true or not trusted or b.owner_met)
  order by
    case when p_sort = 'nearest' then b.dist end asc nulls last,
    case when p_sort = 'age' then b.owner_age_band end asc nulls last,
    b.published_at desc,
    b.id
  limit lim offset off;
end $$;

revoke all on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer, boolean
) from public;
grant execute on function public.search_listings(
  text, text, double precision, double precision, integer, public.age_band[], boolean, boolean,
  boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], text, integer, integer, boolean
) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- "Is everything OK?" after a meeting. Each woman answers once per meeting; the answer only
-- hides the card (Report and Block do their own work through reports and blocks).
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
    and m.status <> 'cancelled'
    and m.starts_at + public.meeting_window() <= now()
    and m.starts_at > now() - make_interval(days => public.checkin_days())
    and not exists (
      select 1 from public.meeting_checkins c where c.meeting_id = m.id and c.user_id = auth.uid()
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
      and m.status <> 'cancelled' and m.starts_at <= now()
  ) then
    raise exception 'meeting_not_found' using errcode = 'P0002';
  end if;
  insert into public.meeting_checkins (meeting_id, user_id, answer)
  values (p_meeting_id, viewer, p_answer)
  on conflict (meeting_id, user_id) do update set answer = excluded.answer, answered_at = now();
end $$;
revoke all on function public.answer_meeting_checkin(uuid, public.meeting_checkin_answer) from public, anon, authenticated;
grant execute on function public.answer_meeting_checkin(uuid, public.meeting_checkin_answer) to authenticated;
