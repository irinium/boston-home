-- T63: book_meeting charged meeting_cost at call time, not the price the booking screen showed.
-- If the price went from 0 to 1 while the screen was open (the pair met, or paid mode was
-- switched on), a booking took a credit without asking. book_meeting now takes the price she
-- confirmed and raises price_changed when it differs; the app then reloads the price and asks
-- again. A call without a price books only a free meeting. Everything else is unchanged.

drop function public.book_meeting(uuid, timestamptz);

create function public.book_meeting(p_request_id uuid, p_starts_at timestamptz, p_expected_price integer default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  req public.connection_requests;
  ends timestamptz := p_starts_at + public.meeting_window();
  new_id uuid := gen_random_uuid();
  cost integer;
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
  -- Lock both women, in a fixed order so two bookings that share one of them cannot deadlock.
  -- Every booking that involves either of them waits here, so the overlap check below sees
  -- the other booking whatever role she has in it.
  perform pg_advisory_xact_lock(hashtext('meetings:' || least(req.owner_id, req.requester_id)::text));
  perform pg_advisory_xact_lock(hashtext('meetings:' || greatest(req.owner_id, req.requester_id)::text));
  if exists (
    select 1 from public.meetings m
    where m.status = 'scheduled'
      and (m.owner_id in (req.owner_id, req.requester_id) or m.requester_id in (req.owner_id, req.requester_id))
      and tstzrange(m.starts_at, m.ends_at) && tstzrange(p_starts_at, ends)
  ) then
    raise exception 'slot_taken' using errcode = '23P01';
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

revoke all on function public.book_meeting(uuid, timestamptz, integer) from public, anon;
grant execute on function public.book_meeting(uuid, timestamptz, integer) to authenticated;
