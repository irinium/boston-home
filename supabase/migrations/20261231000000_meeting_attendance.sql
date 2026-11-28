-- Meeting rules from the product decisions D1, D13 and D14.
--   D1  A pair has "met" only when both women joined the video call, not when 12 hours have passed.
--       Daily reports joins through a webhook (Edge Function `daily-webhook`).
--   D13 Pausing or hiding a listing does not refund the request credit of a pair that already met,
--       and does not cancel a call that both have joined.
--   D14 A paid meeting the other woman cancels after the start, or does not come to, gives the
--       payer her credit back. A payer who did not come herself while the other woman did gets nothing.

alter type public.meeting_status add value if not exists 'missed';
alter type public.credit_reason add value if not exists 'refund_meeting_missed';

-- ---------------------------------------------------------------------------
-- Attendance: one row per woman who joined the call of a meeting. Written only by the service
-- role from Daily's participant.joined webhook; clients have no access.
-- ---------------------------------------------------------------------------
create table public.meeting_attendance (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null,
  primary key (meeting_id, user_id)
);
alter table public.meeting_attendance enable row level security;
revoke all on public.meeting_attendance from public, anon, authenticated;

-- Records that a participant joined the room. Unknown rooms and users who are not participants
-- are ignored (false), so a forged or stale event cannot mark anyone as met. The first join counts.
create function public.record_meeting_join(p_room_name text, p_user uuid, p_joined_at timestamptz)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  m public.meetings;
begin
  select * into m from public.meetings where video_room_name = p_room_name;
  if not found or p_user is null or p_user not in (m.owner_id, m.requester_id) then
    return false;
  end if;
  insert into public.meeting_attendance (meeting_id, user_id, joined_at)
  values (m.id, p_user, coalesce(p_joined_at, now()))
  on conflict (meeting_id, user_id) do nothing;
  return true;
end $$;
revoke all on function public.record_meeting_join(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.record_meeting_join(text, uuid, timestamptz) to service_role;

create function public.has_joined(p_meeting_id uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meeting_attendance where meeting_id = p_meeting_id and user_id = p_user);
$$;
revoke all on function public.has_joined(uuid, uuid) from public, anon, authenticated;

-- Both women joined the call of this meeting.
create function public.both_joined(p_meeting_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) = 2 from public.meeting_attendance a
  join public.meetings m on m.id = a.meeting_id
  where a.meeting_id = p_meeting_id and a.user_id in (m.owner_id, m.requester_id);
$$;
revoke all on function public.both_joined(uuid) from public, anon, authenticated;

-- The pair of this request has met in a call at least once.
create function public.request_met(p_request_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meetings m
    where m.request_id = p_request_id and m.status <> 'cancelled' and public.both_joined(m.id)
  );
$$;
revoke all on function public.request_met(uuid) from public, anon, authenticated;

-- Whether the payer of a paid meeting gets her credit back when it is missed, or when she cancels
-- it herself: yes, unless after the start the other woman came and she herself did not. When the
-- other woman (or a block, suspension or pause) ends it, the payer is refunded regardless.
create function public.payer_refundable(m public.meetings, p_payer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not (
    m.starts_at <= now()
    and not public.has_joined(m.id, p_payer)
    and public.has_joined(m.id, case when p_payer = m.owner_id then m.requester_id else m.owner_id end)
  );
$$;
revoke all on function public.payer_refundable(public.meetings, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ending meetings. Once the room is closed for joining (12 hours after the start) a meeting is
-- completed when both joined and missed otherwise. One function for the cron job and booking.
-- ---------------------------------------------------------------------------
create function public.finish_past_meetings(p_request_id uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer := 0;
  m public.meetings;
begin
  for m in
    select * from public.meetings
    where status = 'scheduled' and starts_at < now() - interval '12 hours'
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
revoke all on function public.finish_past_meetings(uuid) from public, anon, authenticated;

-- The cron job keeps its name; it now finishes meetings by attendance.
create or replace function public.complete_past_meetings() returns integer
language sql security definer set search_path = '' as $$ select public.finish_past_meetings(null) $$;
revoke all on function public.complete_past_meetings() from public, anon, authenticated;

-- A missed paid meeting refunds the payer once (D14).
create function public.refund_missed_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'missed' and old.status = 'scheduled' then
    insert into public.credit_ledger (user_id, delta, reason, ref_id)
    select l.user_id, 1, 'refund_meeting_missed', new.id
    from public.credit_ledger l
    where l.ref_id = new.id and l.reason = 'meeting_booked'
      and public.payer_refundable(new, l.user_id)
      and not exists (
        select 1 from public.credit_ledger r
        where r.ref_id = new.id and r.reason in ('refund_meeting_cancelled', 'refund_meeting_missed')
      );
  end if;
  return new;
end $$;
revoke all on function public.refund_missed_meeting() from public, anon, authenticated;

create trigger meetings_refund_missed after update of status on public.meetings
  for each row execute function public.refund_missed_meeting();

-- Who cancelled a meeting: set by cancel_meeting and by a block (the blocker); null for a
-- suspension or a pause.
alter table public.meetings add column cancelled_by uuid references public.profiles (id) on delete set null;

-- A cancelled paid meeting refunds the payer once: before the start always; after the start
-- (the other woman cancels or blocks, a suspension, a pause) unless the payer is suspended, or
-- she cancels or blocks herself after the other woman came and she did not.
create or replace function public.refund_meeting_credit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status = 'scheduled' then
    insert into public.credit_ledger (user_id, delta, reason, ref_id)
    select l.user_id, 1, 'refund_meeting_cancelled', new.id
    from public.credit_ledger l
    join public.profiles payer on payer.id = l.user_id
    where l.ref_id = new.id and l.reason = 'meeting_booked'
      and (new.starts_at > now() or not payer.is_suspended)
      and (new.cancelled_by is distinct from l.user_id or public.payer_refundable(new, l.user_id))
      and not exists (
        select 1 from public.credit_ledger r
        where r.ref_id = new.id and r.reason in ('refund_meeting_cancelled', 'refund_meeting_missed')
      );
  end if;
  return new;
end $$;

-- A block cancels the pair's scheduled meetings on behalf of the blocker, so a payer who skipped
-- the call cannot block the other woman to get her credit back (D14). Same as before otherwise.
create or replace function public.after_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.connection_requests
  set status = 'declined', responded_at = now()
  where status in ('pending', 'accepted')
    and ((owner_id = new.blocker_id and requester_id = new.blocked_id)
      or (owner_id = new.blocked_id and requester_id = new.blocker_id));
  update public.meetings
  set status = 'cancelled', cancelled_by = new.blocker_id
  where status = 'scheduled'
    and ((owner_id = new.blocker_id and requester_id = new.blocked_id)
      or (owner_id = new.blocked_id and requester_id = new.blocker_id));
  return new;
end $$;

-- The next meeting of a request costs a credit once the pair has met in a call (D1).
create or replace function public.meeting_cost(p_request_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case
    when (select paid_requests_enabled from public.app_settings) and public.request_met(p_request_id) then 1
    else 0
  end;
$$;
revoke all on function public.meeting_cost(uuid) from public, anon, authenticated;

-- cancel_meeting: before the start, or after it as long as the two have not both joined
-- (the other woman did not come). A call both joined cannot be cancelled: it counts as met.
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
  if m.starts_at <= now() and public.both_joined(m.id) then
    raise exception 'meeting_started' using errcode = '22023';
  end if;
  update public.meetings set status = 'cancelled', cancelled_by = auth.uid() where id = m.id;
end $$;

-- book_meeting: unchanged except that a meeting that is over is finished by attendance
-- (finish_past_meetings) instead of always counting as completed.
create or replace function public.book_meeting(p_request_id uuid, p_starts_at timestamptz)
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
  perform public.finish_past_meetings(p_request_id);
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

-- A listing that stops being active declines its open requests (D13): meetings that both women
-- have not joined are cancelled (paid ones refunded by the rules above), and the request credit
-- comes back only to pairs that have not met.
create or replace function public.end_requests_when_listing_inactive() returns trigger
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
      update public.meetings set status = 'cancelled'
      where request_id = r.id and status = 'scheduled' and not public.both_joined(id);
      if not public.request_met(r.id) then
        perform public.refund_request_credit(r.id, 'refund_declined');
      end if;
    end loop;
  end if;
  return new;
end $$;
