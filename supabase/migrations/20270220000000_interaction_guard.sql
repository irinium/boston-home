-- T9: one interaction guard for blocks and suspensions.
--
-- Until now every entry point checked blocks and suspensions its own way (can_meet, is_trusted plus
-- is_blocked_between, inline is_suspended reads, admin_access), and each gap was a separate bug
-- (B1, B10, B11, B12, the #3 suspended booking). From here on there is one rule, in one function:
--
--   can_interact(actor, other, action)
--
-- * A member action between two women (request, accept, book, join, notify) needs both accounts to
--   exist, neither to be suspended, no block in either direction, and two different people.
-- * A moderator action needs an admin account that is not suspended, and a target that is not the
--   moderator herself. Blocks do not apply: a moderator still acts on someone she blocked.
--
-- Every RPC, trigger and sender that lets two women interact calls it (directly, or through
-- can_meet, kept as its pair form). Table triggers repeat the check on connection_requests and
-- meetings, so a function that forgets the guard still cannot create a request, an acceptance or a
-- meeting for a blocked or suspended pair. supabase/tests/270_interaction_guard.sql holds the role x
-- action matrix and fails when a new function that touches requests, meetings or the outboxes is not
-- classified as guarded or exempt.

create type public.interaction as enum ('request', 'accept', 'book', 'join', 'notify', 'moderate');

create function public.can_interact(p_actor uuid, p_other uuid, p_action public.interaction)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_actor is null or p_action is null then false
    when p_action = 'moderate' then
      public.is_admin(p_actor)
      and exists (select 1 from public.profiles p where p.id = p_actor and not p.is_suspended)
      and p_other is distinct from p_actor
    else
      p_other is not null
      and p_other <> p_actor
      and (select count(*) from public.profiles p where p.id in (p_actor, p_other) and not p.is_suspended) = 2
      and not public.is_blocked_between(p_actor, p_other)
  end;
$$;
revoke all on function public.can_interact(uuid, uuid, public.interaction) from public, anon, authenticated;

-- The pair form used by booking, joining and accepting. Same rule, so callers written before T9
-- (and any written later that still call it) stay guarded.
create or replace function public.can_meet(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_interact(a, b, 'book');
$$;

-- Moderators: require_admin reads admin_access, and every admin RPC calls forbid_self_moderation.
create or replace function public.admin_access(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_admin', public.can_interact(p_user, null, 'moderate'),
    'mfa_verified', coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
  );
$$;

create or replace function public.forbid_self_moderation(p_admin uuid, p_target uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  -- require_admin has already refused a caller who is not an active admin, so a refusal here
  -- means the target is the moderator herself.
  if p_target is not null and not public.can_interact(p_admin, p_target, 'moderate') then
    raise exception 'self_moderation' using errcode = '42501';
  end if;
end $$;
revoke all on function public.forbid_self_moderation(uuid, uuid) from public, anon, authenticated;

-- Push: nothing to or about a woman when the pair may not interact.
create or replace function public.notification_deliverable(o public.notification_outbox)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  pair uuid[];
  still_true boolean;
begin
  if not public.push_enabled_for(o.user_id) then
    return false;
  end if;
  if not exists (select 1 from public.live_push_tokens(o.user_id)) then
    return false;
  end if;

  if o.kind in ('request_received', 'request_accepted', 'request_declined') then
    select array[r.owner_id, r.requester_id],
           case o.kind
             when 'request_received' then r.status = 'pending'
             when 'request_accepted' then r.status = 'accepted'
             else r.status = 'declined'
           end
    into pair, still_true
    from public.connection_requests r where r.id = o.ref_id;
  else
    select array[m.owner_id, m.requester_id],
           case o.kind
             when 'meeting_cancelled' then m.status = 'cancelled'
             -- A reminder that arrives after the start is noise.
             when 'meeting_starting' then m.status = 'scheduled' and now() < m.starts_at
             else m.status = 'scheduled'
           end
    into pair, still_true
    from public.meetings m where m.id = o.ref_id;
  end if;

  return coalesce(still_true, false)
    and o.user_id = any(pair)
    and public.can_interact(o.user_id,
      case when pair[1] = o.user_id then pair[2] else pair[1] end, 'notify');
end $$;

-- Email: the request email follows the same rule as the push.
create or replace function public.email_deliverable(o public.email_outbox)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  prof public.profiles;
begin
  if o.kind = 'account_deleted' then
    return o.to_email is not null;
  end if;
  select * into prof from public.profiles where id = o.user_id;
  if not found or (select u.email from auth.users u where u.id = o.user_id) is null then
    return false;
  end if;

  return case o.kind
    when 'request_received' then
      coalesce((select p.request_emails from public.email_preferences p where p.user_id = o.user_id), true)
      and exists (
        select 1 from public.connection_requests r
        where r.id = o.ref_id and r.owner_id = o.user_id and r.status = 'pending'
          and public.can_interact(r.owner_id, r.requester_id, 'notify'))
    when 'account_suspended' then prof.is_suspended
    when 'deletion_warning' then exists (
      select 1 from public.inactivity_warnings w
      where w.user_id = o.user_id and w.notified_at is null and prof.last_active_at <= w.warned_at
        and not public.retention_hold(o.user_id))
    when 'listing_paused' then exists (
      select 1 from public.listings l where l.owner_id = o.user_id and l.status in ('paused', 'hidden'))
    else true
  end;
end $$;

-- Outbox writers: do not queue what the sender would drop anyway.
create or replace function public.notify_on_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform public.enqueue_notification(new.owner_id, 'request_received', new.id);
    end if;
  elsif old.status = 'pending' and new.status in ('accepted', 'declined')
        and public.can_interact(new.requester_id, new.owner_id, 'notify') then
    perform public.enqueue_notification(
      new.requester_id,
      case new.status when 'accepted' then 'request_accepted' else 'request_declined' end::public.notification_kind,
      new.id
    );
  end if;
  return null;
end $$;

create or replace function public.notify_on_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  participant uuid;
begin
  if tg_op = 'INSERT' then
    if new.status = 'scheduled' then
      perform public.enqueue_notification(new.owner_id, 'meeting_booked', new.id);
      perform public.enqueue_notification(new.owner_id, 'meeting_starting', new.id, new.starts_at - interval '10 minutes');
      perform public.enqueue_notification(new.requester_id, 'meeting_starting', new.id, new.starts_at - interval '10 minutes');
    end if;
  elsif old.status = 'scheduled' and new.status = 'cancelled' then
    delete from public.notification_outbox
    where ref_id = new.id and kind in ('meeting_booked', 'meeting_starting') and sent_at is null;
    if public.can_interact(new.owner_id, new.requester_id, 'notify') then
      foreach participant in array array[new.owner_id, new.requester_id] loop
        if participant is distinct from auth.uid() then
          perform public.enqueue_notification(participant, 'meeting_cancelled', new.id);
        end if;
      end loop;
    end if;
  elsif new.status = 'scheduled' and new.starts_at is distinct from old.starts_at then
    update public.notification_outbox set send_after = new.starts_at - interval '10 minutes'
    where ref_id = new.id and kind = 'meeting_starting' and sent_at is null;
  end if;
  return null;
end $$;

-- Sending a request: is_trusted still checks verification; the pair rule is the guard's.
create or replace function public.send_connection_request(p_listing_id uuid, p_message text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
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
     or (target.owner_id <> viewer
         and (not public.can_interact(viewer, target.owner_id, 'request')
              or not public.listing_visible_to(viewer, target))) then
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

-- Backstop on the tables: a request, an acceptance or a scheduled meeting for a pair that may not
-- interact is refused whichever function writes it. The RPCs check first and give their own errors.
create function public.guard_request_interaction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending'
     and not public.can_interact(new.requester_id, new.owner_id, 'request') then
    raise exception 'listing_unavailable' using errcode = 'P0002';
  end if;
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status <> 'accepted')
     and not public.can_interact(new.owner_id, new.requester_id, 'accept') then
    raise exception 'cannot_meet' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_request_interaction() from public, anon, authenticated;
create trigger connection_requests_interaction_guard
  before insert or update of status on public.connection_requests
  for each row execute function public.guard_request_interaction();

create function public.guard_meeting_interaction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'scheduled'
     and (tg_op = 'INSERT' or old.status <> 'scheduled' or new.starts_at is distinct from old.starts_at)
     and not public.can_interact(new.requester_id, new.owner_id, 'book') then
    raise exception 'cannot_meet' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_meeting_interaction() from public, anon, authenticated;
create trigger meetings_interaction_guard
  before insert or update of status, starts_at on public.meetings
  for each row execute function public.guard_meeting_interaction();
