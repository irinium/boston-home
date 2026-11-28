-- Credit reasons for meetings after the first one (used at run time by book_meeting and
-- refund_meeting_credit, so adding the values in this transaction is fine).
alter type public.credit_reason add value if not exists 'meeting_booked';
alter type public.credit_reason add value if not exists 'refund_meeting_cancelled';

-- my_account() also returns the profile fields the app edits (age band, languages),
-- so the profile screen does not need a separate read of the profiles table.
create or replace function public.my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'verification_status', p.verification_status,
    'trusted', public.is_trusted(p.id),
    'photo_path', p.photo_path,
    'age_band', p.age_band,
    'languages', p.languages,
    'is_suspended', p.is_suspended,
    'credits', public.credit_balance(p.id),
    'has_listing', exists (select 1 from public.listings l where l.owner_id = p.id)
  )
  from public.profiles p where p.id = auth.uid();
$$;

-- Video calls have no time limit. A booking reserves a window (meeting_window(), 60 minutes)
-- so that neither woman gets two meetings in that hour; the call is never cut off at ends_at.
comment on column public.meetings.ends_at is
  'End of the reserved booking window (start + meeting_window()) used for overlap checks only. The video call has no time limit.';

-- ---------------------------------------------------------------------------
-- Meetings that are over. A meeting room can be joined until 12 hours after the start;
-- after that the meeting counts as completed, so the pair can book another call.
-- Run on a schedule next to expire_stale_requests (service role only).
-- ---------------------------------------------------------------------------
create function public.complete_past_meetings() returns integer
language sql security definer set search_path = '' as $$
  with done as (
    update public.meetings set status = 'completed'
    where status = 'scheduled' and starts_at < now() - interval '12 hours'
    returning 1
  )
  select count(*)::integer from done;
$$;
revoke all on function public.complete_past_meetings() from public, anon, authenticated;

-- Schedule both clean-up jobs with pg_cron where it exists (Supabase has it; plain test Postgres does not).
-- The app does not depend on the schedule: book_meeting completes past meetings itself and lists filter by time.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('complete-past-meetings', '*/30 * * * *', 'select public.complete_past_meetings()');
    perform cron.schedule('expire-stale-requests', '15 * * * *', 'select public.expire_stale_requests()');
  end if;
end $$;

-- Whether two women may meet: neither is suspended and neither blocked the other.
-- Used by booking, free-time listing and joining the video room.
create function public.can_meet(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles p where p.id in (a, b) and p.is_suspended)
     and not public.is_blocked_between(a, b);
$$;
revoke all on function public.can_meet(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Booking. The database alone decides the reserved window, which times are free and what a
-- booking costs; the app only shows it.
-- ---------------------------------------------------------------------------

-- Every booking reserves this window. Calls have no time limit; the window is the gap between
-- meetings, so neither woman gets two meetings in that hour.
create function public.meeting_window() returns interval
language sql immutable set search_path = '' as $$ select interval '60 minutes' $$;

-- What booking the next meeting of a request costs: 0 until the pair has met (the request's
-- credit covers that), then 1 when paid mode is on. A meeting counts as met 12 hours after
-- its start; a started meeting can no longer be cancelled (cancel_meeting).
create function public.meeting_cost(p_request_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case
    when (select paid_requests_enabled from public.app_settings)
     and exists (
       select 1 from public.meetings m
       where m.request_id = p_request_id
         and (m.status = 'completed' or (m.status = 'scheduled' and m.starts_at < now() - interval '12 hours'))
     ) then 1
    else 0
  end;
$$;
revoke all on function public.meeting_cost(uuid) from public, anon, authenticated;

-- The price the requester sees before booking, computed by the same rule book_meeting charges.
create function public.meeting_price(p_request_id uuid) returns integer
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.connection_requests where id = p_request_id and requester_id = auth.uid()) then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  return public.meeting_cost(p_request_id);
end $$;
revoke all on function public.meeting_price(uuid) from public, anon;
grant execute on function public.meeting_price(uuid) to authenticated;

-- book_meeting: the window comes from the database (no length parameter any more); a meeting
-- that is over no longer blocks a new booking (it is marked completed on the spot); repeat
-- meetings cost a credit (meeting_cost).
drop function public.book_meeting(uuid, timestamptz, integer);
create function public.book_meeting(p_request_id uuid, p_starts_at timestamptz)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  req public.connection_requests;
  ends timestamptz := p_starts_at + public.meeting_window();
  new_id uuid := gen_random_uuid();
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
  if p_starts_at < now() + interval '30 minutes' then
    raise exception 'too_soon' using errcode = '22023';
  end if;
  update public.meetings set status = 'completed'
  where request_id = p_request_id and status = 'scheduled' and starts_at < now() - interval '12 hours';
  if exists (select 1 from public.meetings where request_id = p_request_id and status = 'scheduled') then
    raise exception 'meeting_exists' using errcode = '23505';
  end if;
  if not exists (
    select 1 from public.availability_slots s
    where s.owner_id = req.owner_id and s.starts_at <= p_starts_at and s.ends_at >= ends
  ) then
    raise exception 'slot_unavailable' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('meetings:' || req.owner_id::text));
  if exists (
    select 1 from public.meetings m
    where m.status = 'scheduled'
      and (m.owner_id in (req.owner_id, req.requester_id) or m.requester_id in (req.owner_id, req.requester_id))
      and tstzrange(m.starts_at, m.ends_at) && tstzrange(p_starts_at, ends)
  ) then
    raise exception 'slot_taken' using errcode = '23P01';
  end if;

  if public.meeting_cost(p_request_id) > 0 then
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
revoke all on function public.book_meeting(uuid, timestamptz) from public, anon;
grant execute on function public.book_meeting(uuid, timestamptz) to authenticated;

-- cancel_meeting: only before the start. A started meeting ends as completed, so cancelling
-- after a call cannot keep the next meeting free.
create or replace function public.cancel_meeting(p_meeting_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings;
begin
  select * into m from public.meetings
  where id = p_meeting_id and status = 'scheduled' and auth.uid() in (owner_id, requester_id)
  for update;
  if not found then
    raise exception 'meeting_not_found' using errcode = 'P0002';
  end if;
  if m.starts_at <= now() then
    raise exception 'meeting_started' using errcode = '22023';
  end if;
  update public.meetings set status = 'cancelled' where id = m.id;
end $$;

-- A paid meeting that is cancelled gives the credit back, once: always before the start (the
-- women can only cancel then), and after the start (a block or a suspension) unless the payer
-- herself is suspended.
create function public.refund_meeting_credit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status = 'scheduled' then
    insert into public.credit_ledger (user_id, delta, reason, ref_id)
    select l.user_id, 1, 'refund_meeting_cancelled', new.id
    from public.credit_ledger l
    join public.profiles payer on payer.id = l.user_id
    where l.ref_id = new.id and l.reason = 'meeting_booked'
      and (new.starts_at > now() or not payer.is_suspended)
      and not exists (select 1 from public.credit_ledger r where r.ref_id = new.id and r.reason = 'refund_meeting_cancelled');
  end if;
  return new;
end $$;

create trigger meetings_refund_credit after update of status on public.meetings
  for each row execute function public.refund_meeting_credit();

-- A suspended account (often suspended for safety) meets nobody and keeps no open requests:
-- her scheduled meetings are cancelled (paid ones are refunded to the other woman); requests
-- to her listing are declined and the other women get their credit back; requests she sent
-- are withdrawn without a refund. Lifting the suspension restores nothing.
create function public.end_activity_on_suspension() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if new.is_suspended and not old.is_suspended then
    update public.meetings set status = 'cancelled'
    where status = 'scheduled' and new.id in (owner_id, requester_id);

    for r in
      update public.connection_requests set status = 'declined', responded_at = now()
      where owner_id = new.id and status in ('pending', 'accepted')
      returning id
    loop
      perform public.refund_request_credit(r.id, 'refund_declined');
    end loop;

    update public.connection_requests set status = 'withdrawn', responded_at = now()
    where requester_id = new.id and status in ('pending', 'accepted');
  end if;
  return new;
end $$;
revoke all on function public.end_activity_on_suspension() from public, anon, authenticated;

create trigger profiles_end_activity_on_suspension after update of is_suspended on public.profiles
  for each row execute function public.end_activity_on_suspension();

-- A listing that stops being active (paused or back to draft by its owner, hidden by a
-- moderator) keeps no open requests: they are declined, the senders get their credit back, and
-- meetings booked through them are cancelled (paid ones refunded). The app warns the owner first.
create function public.end_requests_when_listing_inactive() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if old.status = 'active' and new.status <> 'active' then
    for r in
      update public.connection_requests set status = 'declined', responded_at = now()
      where listing_id = new.id and status in ('pending', 'accepted')
      returning id
    loop
      update public.meetings set status = 'cancelled' where request_id = r.id and status = 'scheduled';
      perform public.refund_request_credit(r.id, 'refund_declined');
    end loop;
  end if;
  return new;
end $$;
revoke all on function public.end_requests_when_listing_inactive() from public, anon, authenticated;

create trigger listings_end_requests_when_inactive after update of status on public.listings
  for each row execute function public.end_requests_when_listing_inactive();

-- Start times the requester of an accepted request can book: every 30 minutes inside the
-- owner's free time, at least 30 minutes ahead, and not overlapping any scheduled meeting of
-- either woman. The database is the only place that decides which times are free; the
-- owner's other meetings are not revealed, only left out.
create function public.bookable_starts(p_request_id uuid)
returns setof timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  req public.connection_requests;
  len interval := public.meeting_window();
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
    generate_series(s.starts_at, s.ends_at - len, interval '30 minutes') as t
  where s.owner_id = req.owner_id
    and t >= now() + interval '30 minutes'
    and not exists (
      select 1 from public.meetings m
      where m.status = 'scheduled'
        and (m.owner_id in (req.owner_id, req.requester_id) or m.requester_id in (req.owner_id, req.requester_id))
        and tstzrange(m.starts_at, m.ends_at) && tstzrange(t, t + len)
    )
  order by t
  limit 200;
end $$;
revoke all on function public.bookable_starts(uuid) from public, anon;
grant execute on function public.bookable_starts(uuid) to authenticated;

-- Free-time slots of one owner may not overlap (that would offer the same time twice).
create function public.guard_slot_overlap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('slots:' || new.owner_id::text));
  if exists (
    select 1 from public.availability_slots s
    where s.owner_id = new.owner_id and s.id <> new.id
      and tstzrange(s.starts_at, s.ends_at) && tstzrange(new.starts_at, new.ends_at)
  ) then
    raise exception 'slot_overlaps' using errcode = '23P01';
  end if;
  return new;
end $$;
revoke all on function public.guard_slot_overlap() from public, anon, authenticated;

create trigger availability_slots_no_overlap before insert or update on public.availability_slots
  for each row execute function public.guard_slot_overlap();
