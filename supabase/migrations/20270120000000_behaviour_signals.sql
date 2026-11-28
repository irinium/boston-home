-- Suspicious behaviour signals (T18).
--
-- Real signs of spam or fraud flag the account into the moderation queue:
--   request_burst      very many requests in a short time: more than 10 in an hour, or her whole
--                      daily limit within that hour (send_connection_request caps a day at 10,
--                      or 3 for new accounts, so 11 alone could never be reached);
--   new_account_burst  a new account that starts mass-sending requests right away;
--   contact_attempt    repeated attempts to pass contact details that the filter blocks;
--   link_in_text       a link in a request or in a listing;
--   reports            reports from several different members.
-- The same text sent to several women is not a signal on its own: it is only added to a burst
-- signal as extra evidence for the moderator.
-- An open signal only puts the account in the queue and does not limit her. Only a signal a
-- moderator confirms lowers her daily request limit, for 30 days. Nothing here suspends or bans:
-- only a moderator can. The member is never told she is flagged.

alter type public.moderation_action add value if not exists 'confirm_signal';
alter type public.moderation_action add value if not exists 'clear_signal';

create type public.behaviour_signal_kind as enum
  ('request_burst', 'new_account_burst', 'contact_attempt', 'link_in_text', 'reports');
create type public.behaviour_signal_status as enum ('open', 'confirmed', 'cleared');

-- Thresholds (single row). Service role and the migration only; no client access.
create table public.behaviour_signal_settings (
  id boolean primary key default true check (id),
  -- more than 10 requests in an hour, or her whole daily request limit (app_settings) when it is lower
  burst_requests integer not null default 11 check (burst_requests > 1),
  burst_minutes integer not null default 60 check (burst_minutes > 0),
  -- an account younger than 48 hours that sends 3 requests within an hour
  new_account_hours integer not null default 48 check (new_account_hours > 0),
  new_account_requests integer not null default 3 check (new_account_requests > 1),
  new_account_minutes integer not null default 60 check (new_account_minutes > 0),
  -- blocked messages with contact details within 24 hours
  contact_attempts integer not null default 3 check (contact_attempts > 0),
  contact_attempt_hours integer not null default 24 check (contact_attempt_hours > 0),
  -- different members reporting her within 30 days
  report_reporters integer not null default 2 check (report_reporters > 0),
  report_days integer not null default 30 check (report_days > 0),
  -- the same text to this many women is added to a burst signal as extra evidence
  same_text_min_length integer not null default 20 check (same_text_min_length > 0),
  same_text_recipients integer not null default 3 check (same_text_recipients > 1),
  same_text_days integer not null default 7 check (same_text_days > 0),
  -- requests per 24 hours while a confirmed signal limits her, and for how long
  restricted_daily_requests integer not null default 1 check (restricted_daily_requests >= 0),
  confirmed_restriction_days integer not null default 30 check (confirmed_restriction_days >= 0)
);
insert into public.behaviour_signal_settings default values;
alter table public.behaviour_signal_settings enable row level security;
revoke all on public.behaviour_signal_settings from anon, authenticated;

create table public.behaviour_signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.behaviour_signal_kind not null,
  status public.behaviour_signal_status not null default 'open',
  -- times the pattern was seen again while the signal was open
  occurrences integer not null default 1 check (occurrences > 0),
  -- counts and window of the latest match, and the text when there is one. Never recipient or reporter ids.
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  check ((status = 'open') = (decided_at is null))
);
create unique index behaviour_signals_one_open on public.behaviour_signals (user_id, kind) where status = 'open';
create index behaviour_signals_queue_idx on public.behaviour_signals (created_at, id) where status = 'open';
create index behaviour_signals_user_idx on public.behaviour_signals (user_id, kind, decided_at);
-- Members must not learn that they are flagged: RLS on, no policies, no grants.
alter table public.behaviour_signals enable row level security;
revoke all on public.behaviour_signals from anon, authenticated;

-- Request messages the contact filter blocked: only who and when, never the text (it holds the
-- contact details). The latest text goes to the signal for the moderator.
create table public.blocked_request_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  has_link boolean not null,
  created_at timestamptz not null default now()
);
create index blocked_request_messages_user_idx on public.blocked_request_messages (user_id, created_at);
alter table public.blocked_request_messages enable row level security;
revoke all on public.blocked_request_messages from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Detection
-- ---------------------------------------------------------------------------

-- Message text compared case-, punctuation- and spacing-insensitively.
create function public.normalize_request_text(p_text text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(lower(coalesce(p_text, '')), '[^[:alnum:]]+', ' ', 'g'));
$$;

-- Links and bare domains, as contains_contact_info recognises them. An email address is contact
-- details, not a link, so it is taken out first.
create function public.contains_link(p_text text) returns boolean
language sql immutable set search_path = '' as $$
  select t ~ '(https?://|www\.)'
      or t ~ '[[:alnum:]-]+\.(com|net|org|ua|me|io|ly|app|eu|de|pl|link|info|page)([^[:alnum:]]|$)'
  from (select regexp_replace(lower(coalesce(p_text, '')), '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', ' ', 'g') as t) x;
$$;

-- A cleared signal means a moderator looked at that behaviour and found it fine, so what happened
-- up to that decision never counts again for the same kind.
create function public.signal_window_start(p_user uuid, p_kind public.behaviour_signal_kind, p_window interval)
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(now() - p_window, coalesce(max(s.decided_at), '-infinity'::timestamptz))
  from public.behaviour_signals s
  where s.user_id = p_user and s.kind = p_kind and s.status = 'cleared';
$$;

create function public.raise_behaviour_signal(p_user uuid, p_kind public.behaviour_signal_kind, p_details jsonb)
returns void
language sql security definer set search_path = '' as $$
  insert into public.behaviour_signals (user_id, kind, details)
  values (p_user, p_kind, p_details)
  on conflict (user_id, kind) where status = 'open'
  do update set occurrences = public.behaviour_signals.occurrences + 1,
                last_seen_at = now(),
                details = excluded.details;
$$;

-- The same text to several women, as extra evidence for a burst signal ('{}' when it does not apply).
create function public.same_text_evidence(p_user uuid, p_message text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  cfg public.behaviour_signal_settings;
  normalized text := public.normalize_request_text(p_message);
  n integer;
begin
  select * into cfg from public.behaviour_signal_settings;
  if char_length(normalized) < cfg.same_text_min_length then
    return '{}';
  end if;
  select count(distinct r.owner_id) into n from public.connection_requests r
  where r.requester_id = p_user and r.created_at > now() - make_interval(days => cfg.same_text_days)
    and public.normalize_request_text(r.message) = normalized;
  if n < cfg.same_text_recipients then
    return '{}';
  end if;
  return jsonb_build_object('same_text', jsonb_build_object('recipients', n, 'days', cfg.same_text_days, 'message', p_message));
end $$;

-- Runs after every new request; looks only at the sender's own recent requests (requester index).
create function public.detect_request_signals() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cfg public.behaviour_signal_settings;
  since timestamptz;
  n integer;
  account_created timestamptz;
  is_new boolean;
  app public.app_settings;
  daily_limit integer;
  threshold integer;
begin
  select * into cfg from public.behaviour_signal_settings;
  select created_at into account_created from public.profiles where id = new.requester_id;
  is_new := account_created > now() - make_interval(hours => cfg.new_account_hours);

  -- very many requests in a short time (a brand-new account is covered by new_account_burst below)
  if not is_new then
    -- the same daily limit send_connection_request applies to her
    select * into app from public.app_settings;
    daily_limit := case when account_created > now() - make_interval(days => app.new_account_days)
                        then app.new_account_daily_requests else app.daily_requests end;
    threshold := greatest(least(cfg.burst_requests, daily_limit), 2);
    since := public.signal_window_start(new.requester_id, 'request_burst', make_interval(mins => cfg.burst_minutes));
    select count(*) into n from public.connection_requests r
    where r.requester_id = new.requester_id and r.created_at > since;
    if n >= threshold then
      perform public.raise_behaviour_signal(new.requester_id, 'request_burst',
        jsonb_build_object('requests', n, 'minutes', cfg.burst_minutes)
          || public.same_text_evidence(new.requester_id, new.message));
    end if;
  end if;

  -- a new account mass-sending right away
  if is_new then
    since := public.signal_window_start(new.requester_id, 'new_account_burst', make_interval(mins => cfg.new_account_minutes));
    select count(*) into n from public.connection_requests r
    where r.requester_id = new.requester_id and r.created_at > since;
    if n >= cfg.new_account_requests then
      perform public.raise_behaviour_signal(new.requester_id, 'new_account_burst',
        jsonb_build_object('requests', n, 'minutes', cfg.new_account_minutes,
                           'account_hours', floor(extract(epoch from now() - account_created) / 3600)::integer)
          || public.same_text_evidence(new.requester_id, new.message));
    end if;
  end if;
  return null;
end $$;

create trigger connection_requests_detect_signals after insert on public.connection_requests
  for each row execute function public.detect_request_signals();

-- The app calls this when the contact filter stops a request message (send_connection_request
-- refuses such a message, and that refusal rolls back anything it would record). Only a message
-- the filter really blocks counts, and only for the caller herself.
create function public.record_blocked_request_message(p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  cfg public.behaviour_signal_settings;
  msg text := left(btrim(coalesce(p_message, '')), 300);
  link boolean;
  since timestamptz;
  n integer;
begin
  if viewer is null then
    raise exception 'auth_required' using errcode = '42501';
  end if;
  if not public.contains_contact_info(msg) or not exists (select 1 from public.profiles where id = viewer) then
    return;
  end if;
  select * into cfg from public.behaviour_signal_settings;
  -- a client looping on this call cannot grow the table without bound
  if (select count(*) from public.blocked_request_messages
      where user_id = viewer and created_at > now() - interval '24 hours') >= 100 then
    return;
  end if;
  link := public.contains_link(msg);
  insert into public.blocked_request_messages (user_id, has_link) values (viewer, link);

  if link then
    perform public.raise_behaviour_signal(viewer, 'link_in_text',
      jsonb_build_object('source', 'request', 'message', msg));
  end if;
  since := public.signal_window_start(viewer, 'contact_attempt', make_interval(hours => cfg.contact_attempt_hours));
  select count(*) into n from public.blocked_request_messages b
  where b.user_id = viewer and b.created_at > since;
  if n >= cfg.contact_attempts then
    perform public.raise_behaviour_signal(viewer, 'contact_attempt',
      jsonb_build_object('attempts', n, 'hours', cfg.contact_attempt_hours, 'message', msg));
  end if;
end $$;

-- A link in a listing's title or description (listings are not run through the contact filter).
create function public.detect_listing_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.contains_link(new.title) or public.contains_link(new.about) then
    if tg_op = 'UPDATE' and (public.contains_link(old.title) or public.contains_link(old.about))
       and new.title is not distinct from old.title and new.about is not distinct from old.about then
      return null;
    end if;
    perform public.raise_behaviour_signal(new.owner_id, 'link_in_text',
      jsonb_build_object('source', 'listing', 'message', left(concat_ws(' · ', new.title, nullif(new.about, '')), 300)));
  end if;
  return null;
end $$;

create trigger listings_detect_link after insert or update of title, about on public.listings
  for each row execute function public.detect_listing_link();

-- Reports from several different members.
create function public.detect_report_signal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cfg public.behaviour_signal_settings;
  since timestamptz;
  n integer;
begin
  if new.reported_id is null then
    return null;
  end if;
  select * into cfg from public.behaviour_signal_settings;
  since := public.signal_window_start(new.reported_id, 'reports', make_interval(days => cfg.report_days));
  select count(distinct r.reporter_id) into n from public.reports r
  where r.reported_id = new.reported_id and r.created_at > since and r.reporter_id is not null;
  if n >= cfg.report_reporters then
    perform public.raise_behaviour_signal(new.reported_id, 'reports',
      jsonb_build_object('reporters', n, 'days', cfg.report_days));
  end if;
  return null;
end $$;

create trigger reports_detect_signal after insert on public.reports
  for each row execute function public.detect_report_signal();

-- ---------------------------------------------------------------------------
-- Tightened limit, only after a moderator confirms
-- ---------------------------------------------------------------------------

create function public.is_request_restricted(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.behaviour_signals s, public.behaviour_signal_settings c
    where s.user_id = p_user and s.status = 'confirmed'
      and s.decided_at > now() - make_interval(days => c.confirmed_restriction_days)
  );
$$;

-- Runs on every insert path, after send_connection_request's own (higher) daily limit.
create function public.enforce_request_restriction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  sent integer;
begin
  if public.is_request_restricted(new.requester_id) then
    -- serialize concurrent sends by the same account, so the count below cannot be raced
    perform pg_advisory_xact_lock(hashtext('restricted-requests:' || new.requester_id::text));
    select count(*) into sent from public.connection_requests
    where requester_id = new.requester_id and created_at > now() - interval '24 hours';
    if sent >= (select restricted_daily_requests from public.behaviour_signal_settings) then
      raise exception 'rate_limited' using errcode = '54000';
    end if;
  end if;
  return new;
end $$;

create trigger connection_requests_enforce_restriction before insert on public.connection_requests
  for each row execute function public.enforce_request_restriction();

-- ---------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------

-- Open signals, oldest first. Keyset pagination on (created_at, id), which never change.
create function public.admin_signal_queue(
  p_after_created_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  id uuid,
  user_id uuid,
  display_name text,
  is_suspended boolean,
  kind public.behaviour_signal_kind,
  occurrences integer,
  details jsonb,
  created_at timestamptz,
  last_seen_at timestamptz,
  cursor_created_at text,
  open_reports integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
    select s.id, s.user_id, p.display_name, coalesce(p.is_suspended, false), s.kind, s.occurrences, s.details,
      s.created_at, s.last_seen_at, to_char(s.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      (select count(*)::integer from public.reports r where r.reported_id = s.user_id and r.status in ('open', 'reviewing'))
    from public.behaviour_signals s
    left join public.profiles p on p.id = s.user_id
    where s.status = 'open'
      and (p_after_created_at is null
           or (s.created_at, s.id) > (p_after_created_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by s.created_at, s.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- The log keeps counts only: the signal's text can hold contact details, and moderation_log is
-- append-only and outlives the account.
create function public.signal_log_details(p_details jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select (p_details - 'message' - 'same_text')
    || case when p_details ? 'same_text'
            then jsonb_build_object('same_text_recipients', p_details->'same_text'->'recipients') else '{}' end;
$$;

-- Confirm (the account gets the lower limit for confirmed_restriction_days) or clear (the
-- behaviour so far no longer counts). Both need a reason and are logged. Suspending stays a
-- separate, explicit action.
create function public.admin_decide_signal(p_signal_id uuid, p_confirm boolean, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  signal public.behaviour_signals;
begin
  if p_confirm is null then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select * into signal from public.behaviour_signals where id = p_signal_id for update;
  if not found then
    raise exception 'signal_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, signal.user_id);
  if signal.status <> 'open' then
    raise exception 'signal_not_open' using errcode = '55000';
  end if;

  update public.behaviour_signals
  set status = case when p_confirm then 'confirmed'::public.behaviour_signal_status else 'cleared' end,
      decided_at = now(), decided_by = admin
  where id = p_signal_id;

  perform public.write_moderation_log(admin,
    case when p_confirm then 'confirm_signal'::public.moderation_action else 'clear_signal' end,
    why, p_user := signal.user_id,
    p_details := jsonb_build_object('kind', signal.kind, 'occurrences', signal.occurrences, 'signal', public.signal_log_details(signal.details)));
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.normalize_request_text(text) from public, anon, authenticated;
revoke all on function public.contains_link(text) from public, anon, authenticated;
revoke all on function public.signal_window_start(uuid, public.behaviour_signal_kind, interval) from public, anon, authenticated;
revoke all on function public.raise_behaviour_signal(uuid, public.behaviour_signal_kind, jsonb) from public, anon, authenticated;
revoke all on function public.same_text_evidence(uuid, text) from public, anon, authenticated;
revoke all on function public.signal_log_details(jsonb) from public, anon, authenticated;
revoke all on function public.detect_request_signals() from public, anon, authenticated;
revoke all on function public.record_blocked_request_message(text) from public, anon;
revoke all on function public.detect_listing_link() from public, anon, authenticated;
revoke all on function public.detect_report_signal() from public, anon, authenticated;
revoke all on function public.is_request_restricted(uuid) from public, anon, authenticated;
revoke all on function public.enforce_request_restriction() from public, anon, authenticated;
revoke all on function public.admin_signal_queue(timestamptz, uuid, integer) from public, anon;
revoke all on function public.admin_decide_signal(uuid, boolean, text) from public, anon;

-- the request screen, when the contact filter stops a message
grant execute on function public.record_blocked_request_message(text) to authenticated;
-- admin panel (each checks require_admin)
grant execute on function public.admin_signal_queue(timestamptz, uuid, integer) to authenticated;
grant execute on function public.admin_decide_signal(uuid, boolean, text) to authenticated;
