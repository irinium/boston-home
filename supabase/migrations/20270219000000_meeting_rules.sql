-- T11: one source for the meeting rules. The time windows (when the room opens, when a meeting
-- is over, how long a booking reserves, how much notice a booking needs and the grid of start
-- times) and the error codes of joining and booking were written out in several functions, in
-- the app and in the Edge Functions. They are now defined here once; the database functions
-- below use them, and the app and the Edge Functions read them through meeting_rules().
-- Behaviour is unchanged: the values are the ones the copies had.

-- ---------------------------------------------------------------------------
-- The rules
-- ---------------------------------------------------------------------------

-- The room opens this long before the start (the "meeting starting" push is sent then too).
create function public.meeting_join_opens_before() returns interval
language sql immutable set search_path = '' as $$ select interval '10 minutes' $$;

-- The room can be joined until this long after the start; after that the meeting is over and
-- is finished by attendance (finish_past_meetings).
create function public.meeting_join_closes_after() returns interval
language sql immutable set search_path = '' as $$ select interval '12 hours' $$;

-- meeting_window() (60 minutes, the reserved length of a booking) already lives in
-- 20261128000000_account_and_meetings.sql and is listed in meeting_rules() below.

-- A booking needs at least this much notice.
create function public.booking_notice() returns interval
language sql immutable set search_path = '' as $$ select interval '30 minutes' $$;

-- Bookable start times are offered on this grid inside the owner's free time.
create function public.booking_step() returns interval
language sql immutable set search_path = '' as $$ select interval '30 minutes' $$;

-- Error codes the app explains in words. meeting_for_join raises the join codes (the
-- meeting-join Edge Function passes them on), book_meeting the booking codes. A DB test checks
-- that every code these functions raise is listed here, and an app test that each has a text.
create function public.meeting_join_errors() returns text[]
language sql immutable set search_path = '' as $$
  select array['meeting_not_found', 'meeting_not_active', 'too_early', 'meeting_over']
$$;

create function public.booking_errors() returns text[]
language sql immutable set search_path = '' as $$
  select array['request_not_found', 'request_not_accepted', 'cannot_meet', 'too_soon', 'meeting_exists',
               'slot_unavailable', 'slot_taken', 'price_changed', 'insufficient_credits']
$$;

revoke all on function public.meeting_join_opens_before() from public, anon, authenticated;
revoke all on function public.meeting_join_closes_after() from public, anon, authenticated;
revoke all on function public.booking_notice() from public, anon, authenticated;
revoke all on function public.booking_step() from public, anon, authenticated;
revoke all on function public.meeting_join_errors() from public, anon, authenticated;
revoke all on function public.booking_errors() from public, anon, authenticated;

-- All rules in one answer, for the signed-in app and the Edge Functions. Times are in minutes.
create function public.meeting_rules() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'join_opens_before_minutes', extract(epoch from public.meeting_join_opens_before())::integer / 60,
    'join_closes_after_minutes', extract(epoch from public.meeting_join_closes_after())::integer / 60,
    'reserved_minutes', extract(epoch from public.meeting_window())::integer / 60,
    'booking_notice_minutes', extract(epoch from public.booking_notice())::integer / 60,
    'booking_step_minutes', extract(epoch from public.booking_step())::integer / 60,
    'join_errors', to_jsonb(public.meeting_join_errors()),
    'booking_errors', to_jsonb(public.booking_errors())
  )
$$;
revoke all on function public.meeting_rules() from public, anon;
grant execute on function public.meeting_rules() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- One rule for whether a start time can be booked
-- ---------------------------------------------------------------------------

-- Why a meeting between these two women cannot start at p_starts_at, or null when it can:
-- too_soon, slot_unavailable (not inside the owner's free time) or slot_taken (overlaps a
-- scheduled meeting of either woman). book_meeting refuses with this code, and bookable_starts
-- offers only the times where it is null, so the two can no longer disagree.
create function public.booking_start_problem(p_owner uuid, p_requester uuid, p_starts_at timestamptz)
returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_starts_at < now() + public.booking_notice() then 'too_soon'
    when not exists (
      select 1 from public.availability_slots s
      where s.owner_id = p_owner and s.starts_at <= p_starts_at and s.ends_at >= p_starts_at + public.meeting_window()
    ) then 'slot_unavailable'
    when exists (
      select 1 from public.meetings m
      where m.status = 'scheduled'
        and (m.owner_id in (p_owner, p_requester) or m.requester_id in (p_owner, p_requester))
        and tstzrange(m.starts_at, m.ends_at) && tstzrange(p_starts_at, p_starts_at + public.meeting_window())
    ) then 'slot_taken'
  end
$$;
revoke all on function public.booking_start_problem(uuid, uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The functions that had their own copies
-- ---------------------------------------------------------------------------

-- Bookable starts: the grid inside the owner's free time, filtered by the booking rule above.
-- Unchanged otherwise: only the requester of an accepted request, and nothing when they cannot meet.
create or replace function public.bookable_starts(p_request_id uuid)
returns setof timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  req public.connection_requests;
begin
  select * into req from public.connection_requests where id = p_request_id;
  if not found or req.requester_id is distinct from auth.uid() or req.status <> 'accepted' then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  if not public.can_meet(req.owner_id, req.requester_id) then
    return;
  end if;
  return query
  select distinct t
  from public.availability_slots s,
    generate_series(s.starts_at, s.ends_at - public.meeting_window(), public.booking_step()) as t
  where s.owner_id = req.owner_id
    and public.booking_start_problem(req.owner_id, req.requester_id, t) is null
  order by t
  limit 200;
end $$;

-- book_meeting (T63 version): the start-time checks are the shared rule; the rest is unchanged.
-- The rule runs after both women are locked, so the overlap check sees every other booking.
create or replace function public.book_meeting(p_request_id uuid, p_starts_at timestamptz, p_expected_price integer default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  req public.connection_requests;
  ends timestamptz := p_starts_at + public.meeting_window();
  new_id uuid := gen_random_uuid();
  cost integer;
  problem text;
begin
  select * into req from public.connection_requests where id = p_request_id for update;
  if not found or req.requester_id <> auth.uid() then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  if req.status <> 'accepted' then
    raise exception 'request_not_accepted' using errcode = '22023';
  end if;
  if not public.can_meet(req.owner_id, req.requester_id) then
    raise exception 'cannot_meet' using errcode = '42501';
  end if;
  if p_starts_at < now() + public.booking_notice() then
    raise exception 'too_soon' using errcode = '22023';
  end if;
  perform public.finish_past_meetings(p_request_id);
  if exists (select 1 from public.meetings where request_id = p_request_id and status = 'scheduled') then
    raise exception 'meeting_exists' using errcode = '23505';
  end if;
  -- Lock both women, in a fixed order so two bookings that share one of them cannot deadlock.
  -- Every booking that involves either of them waits here, so the overlap check sees the other
  -- booking whatever role she has in it.
  perform pg_advisory_xact_lock(hashtext('meetings:' || least(req.owner_id, req.requester_id)::text));
  perform pg_advisory_xact_lock(hashtext('meetings:' || greatest(req.owner_id, req.requester_id)::text));
  problem := public.booking_start_problem(req.owner_id, req.requester_id, p_starts_at);
  if problem = 'slot_taken' then
    raise exception 'slot_taken' using errcode = '23P01';
  elsif problem is not null then
    raise exception '%', problem using errcode = '22023';
  end if;

  -- Charge only the price she confirmed. A price can change while the booking screen is open
  -- (the pair met, or paid mode was switched on), so a stale price is refused, never charged.
  -- Without a price the caller has confirmed nothing, which only fits a free meeting.
  cost := public.meeting_cost(p_request_id);
  if cost <> coalesce(p_expected_price, 0) then
    raise exception 'price_changed' using errcode = '22023';
  end if;
  if cost > 0 then
    perform pg_advisory_xact_lock(hashtext('credits:' || req.requester_id::text));
    if public.credit_balance(req.requester_id) < 1 then
      raise exception 'insufficient_credits' using errcode = '53000';
    end if;
    insert into public.credit_ledger (user_id, delta, reason, ref_id)
    values (req.requester_id, -1, 'meeting_booked', new_id);
  end if;

  insert into public.meetings (id, request_id, owner_id, requester_id, starts_at, ends_at)
  values (new_id, p_request_id, req.owner_id, req.requester_id, p_starts_at, ends);
  return new_id;
end $$;

-- Joining: the window comes from the rules; unchanged otherwise.
create or replace function public.meeting_for_join(p_meeting_id uuid, p_user uuid)
returns table (room_name text, starts_at timestamptz, display_name text)
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings;
begin
  select * into m from public.meetings where id = p_meeting_id for update;
  if not found or p_user not in (m.owner_id, m.requester_id) then
    raise exception 'meeting_not_found' using errcode = 'P0002';
  end if;
  if m.status <> 'scheduled' then
    raise exception 'meeting_not_active' using errcode = '22023';
  end if;
  if not public.can_meet(m.owner_id, m.requester_id) then
    raise exception 'meeting_not_active' using errcode = '22023';
  end if;
  -- Once in, the call is never cut off: it has no time limit.
  if now() < m.starts_at - public.meeting_join_opens_before() then
    raise exception 'too_early' using errcode = '22023';
  end if;
  if now() > m.starts_at + public.meeting_join_closes_after() then
    raise exception 'meeting_over' using errcode = '22023';
  end if;

  if m.video_room_name is null then
    m.video_room_name := 'bh-' || replace(gen_random_uuid()::text, '-', '');
    update public.meetings set video_room_name = m.video_room_name where id = m.id;
  end if;

  return query
  select m.video_room_name, m.starts_at, coalesce(p.display_name, '')
  from public.profiles p where p.id = p_user;
end $$;

-- Finishing meetings once the room is closed for joining; unchanged otherwise.
create or replace function public.finish_past_meetings(p_request_id uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer := 0;
  m public.meetings;
begin
  for m in
    select * from public.meetings
    where status = 'scheduled' and starts_at < now() - public.meeting_join_closes_after()
      and (p_request_id is null or request_id = p_request_id)
    for update skip locked
  loop
    update public.meetings
    set status = case when public.both_joined(m.id) then 'completed'::public.meeting_status else 'missed'::public.meeting_status end
    where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- The "meeting starting" push goes out when the room opens; unchanged otherwise.
create or replace function public.notify_on_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  participant uuid;
begin
  if tg_op = 'INSERT' then
    if new.status = 'scheduled' then
      perform public.enqueue_notification(new.owner_id, 'meeting_booked', new.id);
      perform public.enqueue_notification(new.owner_id, 'meeting_starting', new.id, new.starts_at - public.meeting_join_opens_before());
      perform public.enqueue_notification(new.requester_id, 'meeting_starting', new.id, new.starts_at - public.meeting_join_opens_before());
    end if;
  elsif old.status = 'scheduled' and new.status = 'cancelled' then
    delete from public.notification_outbox
    where ref_id = new.id and kind in ('meeting_booked', 'meeting_starting') and sent_at is null;
    if not public.is_blocked_between(new.owner_id, new.requester_id) then
      foreach participant in array array[new.owner_id, new.requester_id] loop
        if participant is distinct from auth.uid() then
          perform public.enqueue_notification(participant, 'meeting_cancelled', new.id);
        end if;
      end loop;
    end if;
  elsif new.status = 'scheduled' and new.starts_at is distinct from old.starts_at then
    update public.notification_outbox set send_after = new.starts_at - public.meeting_join_opens_before()
    where ref_id = new.id and kind = 'meeting_starting' and sent_at is null;
  end if;
  return null;
end $$;
