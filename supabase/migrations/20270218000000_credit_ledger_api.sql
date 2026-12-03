-- T10: one credit ledger API. Every write to credit_ledger goes through three functions:
--
--   spend_credit(user, reason, ref, amount)  takes credits for a request or a repeat meeting,
--                                            under the user's credits lock and only from a
--                                            balance that covers it (insufficient_credits).
--   refund_credit(ref, reason)               gives a spend back to the user who paid it, once.
--   post_credit(user, delta, reason, ref)    every other entry: store purchases, store refunds
--                                            and reversed refunds, gifts and adjustments.
--
-- Spend once and refund once are database guarantees, not checks each caller has to repeat:
--   * one purchase grant and one spend per ref (an allow-list of reasons: store refunds and
--     reversed refunds may alternate for one purchase and stay exactly-once by the purchase row
--     status; gifts, bonuses and adjustments may repeat for one ref);
--   * one refund per spend, whatever the reason (a request is refunded as declined, withdrawn
--     or expired, never two of them; a meeting as cancelled or missed, never both).
-- A second refund is a no-op (refund_credit answers false), so callers can refund on every path
-- that ends a request or a meeting without checking first. A test (250_credit_ledger_api.sql)
-- fails when any other database function writes to credit_ledger.

-- ---------------------------------------------------------------- guarantees
create unique index credit_ledger_ref_reason_once on public.credit_ledger (ref_id, reason)
  where reason in ('purchase', 'request_sent', 'meeting_booked');
create unique index credit_ledger_refund_once on public.credit_ledger (ref_id)
  where reason in ('refund_declined', 'refund_expired', 'refund_withdrawn', 'refund_meeting_cancelled', 'refund_meeting_missed');
-- Covered by credit_ledger_ref_reason_once.
drop index public.credit_ledger_purchase_once_idx;

-- ---------------------------------------------------------------- the API
-- The reasons a spend can carry, and the refund reasons that give each one back.
create function public.credit_refund_of(p_reason public.credit_reason) returns public.credit_reason
language sql immutable set search_path = '' as $$
  select case
    when p_reason in ('refund_declined', 'refund_expired', 'refund_withdrawn') then 'request_sent'::public.credit_reason
    when p_reason in ('refund_meeting_cancelled', 'refund_meeting_missed') then 'meeting_booked'::public.credit_reason
  end;
$$;

-- Takes p_amount credits from p_user for p_ref (the request or meeting id, created by the caller
-- in the same transaction). Concurrent spends of one user are serialised by her credits lock,
-- which grant_purchase and lock_purchase take too, so two spends never share one credit.
create function public.spend_credit(p_user uuid, p_reason public.credit_reason, p_ref uuid, p_amount integer default 1)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_reason not in ('request_sent', 'meeting_booked') then
    raise exception 'not_a_spend_reason' using errcode = '22023';
  end if;
  if p_user is null or p_ref is null or p_amount is null or p_amount < 1 then
    raise exception 'invalid_spend' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('credits:' || p_user::text));
  if public.credit_balance(p_user) < p_amount then
    raise exception 'insufficient_credits' using errcode = '53000';
  end if;
  insert into public.credit_ledger (user_id, delta, reason, ref_id)
  values (p_user, -p_amount, p_reason, p_ref);
exception when unique_violation then
  raise exception 'already_spent' using errcode = '23505';
end $$;

-- Gives back what was spent on p_ref, to the user who paid it, once. Returns true when it wrote
-- the refund; false when nothing was spent on p_ref or it was already refunded (by any reason).
-- The reason has to match the spend: request refunds for request_sent, meeting refunds for
-- meeting_booked.
create function public.refund_credit(p_ref uuid, p_reason public.credit_reason)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  spent_for public.credit_reason := public.credit_refund_of(p_reason);
  spent public.credit_ledger;
begin
  if spent_for is null then
    raise exception 'not_a_refund_reason' using errcode = '22023';
  end if;
  select * into spent from public.credit_ledger
  where ref_id = p_ref and reason in ('request_sent', 'meeting_booked');
  if not found then
    return false;
  end if;
  if spent.reason <> spent_for then
    raise exception 'refund_reason_mismatch' using errcode = '22023';
  end if;
  insert into public.credit_ledger (user_id, delta, reason, ref_id)
  values (spent.user_id, -spent.delta, p_reason, p_ref)
  on conflict do nothing;
  return found;
end $$;

-- Every other entry: purchases ('purchase'), store refunds ('refund', may leave a negative
-- balance), reversed refunds ('refund_reversed'), gifts, bonuses and adjustments. Spends and their
-- refunds are refused here, so they can only be written by spend_credit and refund_credit.
create function public.post_credit(p_user uuid, p_delta integer, p_reason public.credit_reason, p_ref uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_reason in ('request_sent', 'meeting_booked') or public.credit_refund_of(p_reason) is not null then
    raise exception 'use_spend_or_refund_credit' using errcode = '22023';
  end if;
  insert into public.credit_ledger (user_id, delta, reason, ref_id)
  values (p_user, p_delta, p_reason, p_ref);
end $$;

revoke all on function public.credit_refund_of(public.credit_reason) from public, anon, authenticated;
revoke all on function public.spend_credit(uuid, public.credit_reason, uuid, integer) from public, anon, authenticated;
revoke all on function public.refund_credit(uuid, public.credit_reason) from public, anon, authenticated;
revoke all on function public.post_credit(uuid, integer, public.credit_reason, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- refunds through the API
-- Kept under its name: respond_to_request, withdraw_request, expire_stale_requests, suspensions,
-- pauses, listing deletes and blocks all call it.
create or replace function public.refund_request_credit(p_request_id uuid, p_reason public.credit_reason)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refund_credit(p_request_id, p_reason);
end $$;

-- A missed paid meeting refunds the payer once (D14). Rules unchanged.
create or replace function public.refund_missed_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  payer uuid;
begin
  if new.status = 'missed' and old.status = 'scheduled' then
    select user_id into payer from public.credit_ledger where ref_id = new.id and reason = 'meeting_booked';
    if found and public.payer_refundable(new, payer) then
      perform public.refund_credit(new.id, 'refund_meeting_missed');
    end if;
  end if;
  return new;
end $$;

-- A cancelled paid meeting refunds the payer once: before the start always; after the start
-- (the other woman cancels, a block, a suspension, a pause) unless the payer is suspended, or
-- she cancels herself after the other woman came and she did not. Rules unchanged.
create or replace function public.refund_meeting_credit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  payer public.profiles;
begin
  if new.status = 'cancelled' and old.status = 'scheduled' then
    select p.* into payer from public.credit_ledger l join public.profiles p on p.id = l.user_id
    where l.ref_id = new.id and l.reason = 'meeting_booked';
    if found
       and (new.starts_at > now() or not payer.is_suspended)
       and (new.cancelled_by is distinct from payer.id or public.payer_refundable(new, payer.id)) then
      perform public.refund_credit(new.id, 'refund_meeting_cancelled');
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- spends and purchases through the API
-- The functions below are unchanged except that their ledger writes call the API.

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
    perform public.spend_credit(viewer, 'request_sent', new_id);
  end if;

  insert into public.connection_requests (id, listing_id, owner_id, requester_id, message)
  values (new_id, p_listing_id, target.owner_id, viewer, p_message);
  return new_id;
end $$;

create or replace function public.book_meeting(p_request_id uuid, p_starts_at timestamptz, p_expected_price integer default null)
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
    perform public.spend_credit(req.requester_id, 'meeting_booked', new_id, cost);
  end if;

  insert into public.meetings (id, request_id, owner_id, requester_id, starts_at, ends_at)
  values (new_id, p_request_id, req.owner_id, req.requester_id, p_starts_at, ends);
  return new_id;
end $$;

create or replace function public.grant_purchase(
  p_user uuid,
  p_store public.purchase_store,
  p_purchase_id text,
  p_product_id text,
  p_environment public.purchase_environment,
  p_purchased_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pack public.credit_packs;
  existing public.credit_purchases;
  new_id uuid;
begin
  -- Lock order everywhere: this transaction first, then the user's credits (see lock_purchase).
  -- The first makes a refund that arrives while this grant is still open wait for it.
  perform pg_advisory_xact_lock(hashtext('purchase:' || p_store::text || ':' || p_purchase_id));
  -- serialize with spends of the same user (see send_connection_request)
  perform pg_advisory_xact_lock(hashtext('credits:' || p_user::text));

  -- Inactive packs are still honoured: the buyer has paid for them.
  select * into pack from public.credit_packs where id = p_product_id;
  if not found then
    raise exception 'unknown_product' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  -- Refunded before we granted it: read after the transaction lock, so a refund that
  -- committed while this call waited is seen.
  if exists (select 1 from public.purchase_revocations where store = p_store and purchase_id = p_purchase_id) then
    raise exception 'purchase_revoked' using errcode = '22023';
  end if;

  -- The unique key settles a race between two accounts sending the same receipt.
  insert into public.credit_purchases (user_id, store, purchase_id, product_id, credits, environment, purchased_at)
  values (p_user, p_store, p_purchase_id, pack.id, pack.credits, p_environment, p_purchased_at)
  on conflict (store, purchase_id) do nothing
  returning id into new_id;

  if new_id is null then
    select * into existing from public.credit_purchases where store = p_store and purchase_id = p_purchase_id;
    if existing.user_id is distinct from p_user then
      raise exception 'purchase_owned_by_other' using errcode = '42501';
    end if;
    if existing.status = 'revoked' then
      raise exception 'purchase_revoked' using errcode = '22023';
    end if;
    return jsonb_build_object('credits', existing.credits, 'balance', public.credit_balance(p_user), 'duplicate', true);
  end if;

  perform public.post_credit(p_user, pack.credits, 'purchase', new_id);

  return jsonb_build_object('credits', pack.credits, 'balance', public.credit_balance(p_user), 'duplicate', false);
end $$;

create or replace function public.revoke_purchase(p_store public.purchase_store, p_purchase_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.credit_purchases;
begin
  p := public.lock_purchase(p_store, p_purchase_id);
  if p.id is null then
    insert into public.purchase_revocations (store, purchase_id) values (p_store, p_purchase_id)
    on conflict (store, purchase_id) do nothing;
    return jsonb_build_object('status', 'recorded', 'credits', 0);
  end if;
  if p.status = 'revoked' then
    return jsonb_build_object('status', 'already_revoked', 'credits', 0);
  end if;

  update public.credit_purchases set status = 'revoked', revoked_at = now() where id = p.id;
  if p.user_id is not null then
    perform public.post_credit(p.user_id, -p.credits, 'refund', p.id);
  end if;
  return jsonb_build_object('status', 'revoked', 'credits', p.credits);
end $$;

create or replace function public.restore_purchase(p_store public.purchase_store, p_purchase_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.credit_purchases;
begin
  p := public.lock_purchase(p_store, p_purchase_id);
  if p.id is null then
    delete from public.purchase_revocations where store = p_store and purchase_id = p_purchase_id;
    return jsonb_build_object('status', 'not_found', 'credits', 0);
  end if;
  if p.status <> 'revoked' then
    return jsonb_build_object('status', 'not_revoked', 'credits', 0);
  end if;

  update public.credit_purchases set status = 'granted', revoked_at = null where id = p.id;
  if p.user_id is not null then
    perform public.post_credit(p.user_id, p.credits, 'refund_reversed', p.id);
  end if;
  return jsonb_build_object('status', 'restored', 'credits', p.credits);
end $$;
