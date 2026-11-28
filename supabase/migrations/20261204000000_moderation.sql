-- Moderation admin panel: admins, an append-only audit log and the RPCs the admin web app calls.
--
-- Rules:
--   * Admins are rows in `admin_users`, managed with the service role (see admin/README.md). They are
--     staff accounts: an admin account has no member profile data, no listing and cannot get one.
--   * Every admin RPC goes through `require_admin`: the caller must be in `admin_users`, not
--     suspended, and signed in with a second factor (JWT `aal` = `aal2`).
--   * Nobody moderates herself: an action whose target is the caller's own account, listing or a
--     report about her is refused with `self_moderation`.
--   * Every moderation action writes one row to `moderation_log` in the same transaction. The log is
--     append-only for every role.
--   * Unsuspending lifts the suspension only. Blocks that members created (including the automatic
--     block a report adds) stay, so nobody has to see a person she reported again.
--   * A hidden listing stays hidden: its owner can neither unhide nor delete it (and so cannot
--     publish the same text again under a new id). Deleting the whole account still works.
--   * The admin RPCs never return the reporter's identity, contact details or exact location.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create type public.moderation_action as enum (
  'suspend_account', 'unsuspend_account', 'hide_listing', 'unhide_listing', 'set_report_status'
);

create table public.moderation_log (
  id bigint generated always as identity primary key,
  -- kept (as null) after the admin's account is deleted, so the history survives.
  admin_id uuid references auth.users (id) on delete set null,
  action public.moderation_action not null,
  target_user_id uuid,
  target_listing_id uuid,
  target_report_id uuid,
  reason text not null default '' check (char_length(reason) <= 500),
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index moderation_log_recent_idx on public.moderation_log (id desc);
create index moderation_log_target_user_idx on public.moderation_log (target_user_id);

alter table public.admin_users enable row level security;
alter table public.moderation_log enable row level security;
-- No policies and no grants: clients reach both tables only through the functions below.
revoke all on public.admin_users, public.moderation_log from public, anon, authenticated;

-- The only change allowed is the `on delete set null` of admin_id once that admin's account is
-- actually gone; nobody can erase who acted while the account exists.
create function public.moderation_log_immutable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.admin_id is not null and new.admin_id is null
     and (to_jsonb(new) - 'admin_id') = (to_jsonb(old) - 'admin_id')
     and not exists (select 1 from auth.users u where u.id = old.admin_id) then
    return new;
  end if;
  raise exception 'moderation_log_is_append_only' using errcode = '42501';
end $$;

create trigger moderation_log_no_change before update or delete on public.moderation_log
  for each row execute function public.moderation_log_immutable();
create trigger moderation_log_no_truncate before truncate on public.moderation_log
  for each statement execute function public.moderation_log_immutable();

-- ---------------------------------------------------------------------------
-- Staff accounts: an admin is never also a member
-- ---------------------------------------------------------------------------

create function public.is_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (select 1 from public.admin_users a where a.user_id = p_user);
$$;

-- Every auth user gets an empty profile (handle_new_user); a staff account must leave it empty.
create function public.guard_admin_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.listings l where l.owner_id = new.user_id)
     or exists (select 1 from public.profiles p where p.id = new.user_id
                and (p.display_name is not null or p.photo_path is not null))
     or exists (select 1 from public.connection_requests r where r.requester_id = new.user_id) then
    raise exception 'staff_account_required' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger admin_users_staff_only before insert or update on public.admin_users
  for each row execute function public.guard_admin_user();

create function public.guard_admin_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.display_name is not null or new.photo_path is not null) and public.is_admin(new.id) then
    raise exception 'staff_account_cannot_be_member' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger profiles_admin_staff_only before update of display_name, photo_path on public.profiles
  for each row execute function public.guard_admin_profile();

create function public.guard_admin_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin(new.owner_id) then
    raise exception 'staff_account_cannot_be_member' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger listings_admin_staff_only before insert on public.listings
  for each row execute function public.guard_admin_listing();

-- ---------------------------------------------------------------------------
-- Rules that hold for members, whoever triggers them
-- ---------------------------------------------------------------------------

-- The one list of serious report reasons: auto-suspension (after_report) and the triage order of
-- the queue both use it.
create function public.is_serious_report_reason(p_reason public.report_reason) returns boolean
language sql immutable set search_path = '' as $$
  select p_reason in ('is_man', 'threat', 'stalking', 'underage');
$$;

-- Same behaviour as in the initial migration; only the reason list now comes from the helper.
create or replace function public.after_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  settings public.app_settings;
  interacted boolean;
  serious_reporters integer;
  snap jsonb;
begin
  if new.reported_id is null then
    return new;
  end if;

  select jsonb_build_object(
    'display_name', p.display_name,
    'listing', (select jsonb_build_object('title', l.title, 'about', l.about, 'looking_for', l.looking_for)
                from public.listings l where l.owner_id = p.id),
    'request_message', (select r.message from public.connection_requests r where r.id = new.request_id)
  ) into snap
  from public.profiles p where p.id = new.reported_id;
  update public.reports set snapshot = coalesce(snap, '{}') where id = new.id;

  -- The reporter never has to see this account again.
  if new.reporter_id is not null then
    insert into public.blocks (blocker_id, blocked_id)
    values (new.reporter_id, new.reported_id) on conflict do nothing;
  end if;

  if public.is_serious_report_reason(new.reason) then
    select * into settings from public.app_settings;
    -- A report from someone who actually dealt with the account suspends it at once.
    -- Strangers' reports need several distinct reporters, so a single malicious report
    -- cannot take down an honest woman's listing.
    select exists (
      select 1 from public.connection_requests r
      where (r.owner_id = new.reporter_id and r.requester_id = new.reported_id)
         or (r.requester_id = new.reporter_id and r.owner_id = new.reported_id)
    ) into interacted;
    select count(distinct reporter_id) into serious_reporters
    from public.reports
    where reported_id = new.reported_id
      and public.is_serious_report_reason(reason)
      and status in ('open', 'reviewing');

    if interacted or serious_reporters >= settings.auto_suspend_report_threshold then
      update public.profiles
      set is_suspended = true, suspended_reason = 'auto: report ' || new.id
      where id = new.reported_id and not is_suspended;
    end if;
  end if;
  return new;
end $$;

-- A hidden listing cannot be deleted by its owner, so a hide cannot be undone by re-posting.
-- Deleting the whole account (a cascade run by the table owner) is still allowed.
create function public.guard_hidden_listing_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'hidden' and current_user in ('authenticated', 'anon') then
    raise exception 'listing_hidden_by_moderation' using errcode = '42501';
  end if;
  return old;
end $$;

create trigger listings_keep_hidden before delete on public.listings
  for each row execute function public.guard_hidden_listing_delete();

-- A suspended account keeps no open requests (end_activity_on_suspension). This guard also stops
-- any later path from accepting a request when either woman is suspended.
create function public.guard_request_acceptance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted'
     and exists (select 1 from public.profiles p where p.id in (new.owner_id, new.requester_id) and p.is_suspended) then
    raise exception 'account_suspended' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger connection_requests_no_suspended_accept before update of status on public.connection_requests
  for each row execute function public.guard_request_acceptance();

-- ---------------------------------------------------------------------------
-- Internal helpers (not granted to clients)
-- ---------------------------------------------------------------------------

-- May the caller use the panel right now? In admin_users, not suspended, second factor passed.
create function public.admin_access(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_admin', public.is_admin(p_user)
      and not coalesce((select p.is_suspended from public.profiles p where p.id = p_user), false),
    'mfa_verified', coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
  );
$$;

-- Returns the calling admin's id, or raises `not_admin`.
create function public.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  access jsonb := public.admin_access(caller);
begin
  if not (access ->> 'is_admin')::boolean or not (access ->> 'mfa_verified')::boolean then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return caller;
end $$;

create function public.forbid_self_moderation(p_admin uuid, p_target uuid) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_target is not null and p_target = p_admin then
    raise exception 'self_moderation' using errcode = '42501';
  end if;
end $$;

-- Returns the trimmed reason, or raises `reason_required` / `reason_too_long`.
create function public.require_reason(p_reason text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  trimmed text := btrim(coalesce(p_reason, ''));
begin
  if char_length(trimmed) < 3 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if char_length(trimmed) > 500 then
    raise exception 'reason_too_long' using errcode = '22023';
  end if;
  return trimmed;
end $$;

create function public.write_moderation_log(
  p_admin uuid, p_action public.moderation_action, p_reason text,
  p_user uuid default null, p_listing uuid default null, p_report uuid default null,
  p_details jsonb default '{}'
) returns bigint
language sql security definer set search_path = '' as $$
  insert into public.moderation_log (admin_id, action, reason, target_user_id, target_listing_id, target_report_id, details)
  values (p_admin, p_action, coalesce(p_reason, ''), p_user, p_listing, p_report, coalesce(p_details, '{}'))
  returning id;
$$;

-- ---------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------

-- Lets the panel decide, right after sign-in, whether to ask for the second factor or sign out.
create function public.admin_whoami() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('user_id', auth.uid()) || public.admin_access(auth.uid());
$$;

-- Report queue in triage order: serious reasons first, then oldest. Keyset pagination on
-- (priority, created_at, id); every part of the key is fixed once a report exists.
create function public.admin_report_queue(
  p_statuses public.report_status[] default array['open', 'reviewing']::public.report_status[],
  p_after_priority integer default null,
  p_after_created_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  id uuid,
  reason public.report_reason,
  is_serious boolean,
  priority integer,
  details text,
  snapshot jsonb,
  status public.report_status,
  created_at timestamptz,
  -- created_at with full microsecond precision, to pass back as the cursor (a JS Date keeps only ms).
  cursor_created_at text,
  resolved_at timestamptz,
  reported_id uuid,
  reported_display_name text,
  reported_is_suspended boolean,
  listing_id uuid,
  listing_status public.listing_status,
  open_reports_against integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
    select q.id, q.reason, q.serious, q.priority, q.details, q.snapshot, q.status, q.created_at,
      to_char(q.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), q.resolved_at,
      q.reported_id, p.display_name, coalesce(p.is_suspended, false), l.id, l.status,
      (select count(*)::integer from public.reports o
       where o.reported_id = q.reported_id and o.status in ('open', 'reviewing'))
    from (
      select r.*, public.is_serious_report_reason(r.reason) as serious,
        case when public.is_serious_report_reason(r.reason) then 0 else 1 end as priority
      from public.reports r
      where r.status = any (coalesce(p_statuses, array['open', 'reviewing']::public.report_status[]))
    ) q
    left join public.profiles p on p.id = q.reported_id
    left join public.listings l on l.owner_id = q.reported_id
    where p_after_created_at is null
       or (q.priority, q.created_at, q.id) > (coalesce(p_after_priority, 0), p_after_created_at,
                                              coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid))
    order by q.priority, q.created_at, q.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- What a moderator needs to decide on an account. No contact details or coordinates.
create function public.admin_account(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  result jsonb;
begin
  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'created_at', p.created_at,
    'verification_status', p.verification_status,
    'is_suspended', p.is_suspended,
    'suspended_reason', p.suspended_reason,
    'is_admin', public.is_admin(p.id),
    'is_self', p.id = admin,
    'listing', (select jsonb_build_object('id', l.id, 'status', l.status, 'title', l.title)
                from public.listings l where l.owner_id = p.id),
    'open_reports', (select count(*) from public.reports r
                     where r.reported_id = p.id and r.status in ('open', 'reviewing')),
    'total_reports', (select count(*) from public.reports r where r.reported_id = p.id)
  ) into result
  from public.profiles p where p.id = p_user_id;
  if result is null then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  return result;
end $$;

-- Suspending an admin also locks her out of the panel (require_admin), so one moderator can stop
-- another. The suspension trigger of the core migrations ends her meetings and open requests.
create function public.admin_suspend_account(p_user_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  target public.profiles;
begin
  perform public.forbid_self_moderation(admin, p_user_id);
  select * into target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if target.is_suspended then
    raise exception 'already_suspended' using errcode = '55000';
  end if;
  update public.profiles set is_suspended = true, suspended_reason = why where id = p_user_id;
  perform public.write_moderation_log(admin, 'suspend_account', why, p_user := p_user_id);
end $$;

-- Lifts the suspension only. Blocks between members are left exactly as they are.
create function public.admin_unsuspend_account(p_user_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  target public.profiles;
begin
  perform public.forbid_self_moderation(admin, p_user_id);
  select * into target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if not target.is_suspended then
    raise exception 'not_suspended' using errcode = '55000';
  end if;
  update public.profiles set is_suspended = false, suspended_reason = null where id = p_user_id;
  perform public.write_moderation_log(admin, 'unsuspend_account', why, p_user := p_user_id,
    p_details := jsonb_build_object('previous_reason', target.suspended_reason));
end $$;

create function public.admin_hide_listing(p_listing_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  target public.listings;
begin
  select * into target from public.listings where id = p_listing_id for update;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, target.owner_id);
  if target.status = 'hidden' then
    raise exception 'already_hidden' using errcode = '55000';
  end if;
  update public.listings set status = 'hidden' where id = p_listing_id;
  perform public.write_moderation_log(admin, 'hide_listing', why, p_user := target.owner_id,
    p_listing := p_listing_id, p_details := jsonb_build_object('previous_status', target.status));
end $$;

-- An unhidden listing comes back paused: the owner decides when to publish it again.
create function public.admin_unhide_listing(p_listing_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  target public.listings;
begin
  select * into target from public.listings where id = p_listing_id for update;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, target.owner_id);
  if target.status <> 'hidden' then
    raise exception 'not_hidden' using errcode = '55000';
  end if;
  update public.listings set status = 'paused' where id = p_listing_id;
  perform public.write_moderation_log(admin, 'unhide_listing', why, p_user := target.owner_id,
    p_listing := p_listing_id);
end $$;

create function public.admin_set_report_status(p_report_id uuid, p_status public.report_status, p_note text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  note text := btrim(coalesce(p_note, ''));
  target public.reports;
begin
  if char_length(note) > 500 then
    raise exception 'reason_too_long' using errcode = '22023';
  end if;
  if p_status is null or p_status = 'open' then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select * into target from public.reports where id = p_report_id for update;
  if not found then
    raise exception 'report_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, target.reported_id);
  if target.status = p_status then
    raise exception 'status_unchanged' using errcode = '55000';
  end if;
  -- A closed report only switches between resolved and dismissed; it never goes back to the queue.
  if target.status in ('resolved', 'dismissed') and p_status = 'reviewing' then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.reports
  set status = p_status,
      resolved_at = case when p_status in ('resolved', 'dismissed') then now() end
  where id = p_report_id;
  perform public.write_moderation_log(admin, 'set_report_status', note, p_user := target.reported_id,
    p_report := p_report_id, p_details := jsonb_build_object('from', target.status, 'to', p_status));
end $$;

-- Audit log, newest first, with keyset pagination on id.
create function public.admin_moderation_log(
  p_before_id bigint default null,
  p_target_user_id uuid default null,
  p_limit integer default 50
) returns table (
  id bigint,
  admin_id uuid,
  action public.moderation_action,
  target_user_id uuid,
  target_listing_id uuid,
  target_report_id uuid,
  reason text,
  details jsonb,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
    select g.id, g.admin_id, g.action, g.target_user_id, g.target_listing_id, g.target_report_id,
      g.reason, g.details, g.created_at
    from public.moderation_log g
    where (p_before_id is null or g.id < p_before_id)
      and (p_target_user_id is null or g.target_user_id = p_target_user_id)
    order by g.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- ---------------------------------------------------------------------------
-- Grants (PostgreSQL grants EXECUTE to PUBLIC by default, so revoke first)
-- ---------------------------------------------------------------------------

revoke all on function public.moderation_log_immutable() from public, anon, authenticated;
revoke all on function public.is_admin(uuid) from public, anon, authenticated;
revoke all on function public.guard_admin_user() from public, anon, authenticated;
revoke all on function public.guard_admin_profile() from public, anon, authenticated;
revoke all on function public.guard_admin_listing() from public, anon, authenticated;
revoke all on function public.guard_hidden_listing_delete() from public, anon, authenticated;
revoke all on function public.guard_request_acceptance() from public, anon, authenticated;
revoke all on function public.is_serious_report_reason(public.report_reason) from public, anon, authenticated;
revoke all on function public.after_report() from public, anon, authenticated;
revoke all on function public.admin_access(uuid) from public, anon, authenticated;
revoke all on function public.require_admin() from public, anon, authenticated;
revoke all on function public.forbid_self_moderation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.require_reason(text) from public, anon, authenticated;
revoke all on function public.write_moderation_log(uuid, public.moderation_action, text, uuid, uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.admin_whoami() from public, anon;
revoke all on function public.admin_report_queue(public.report_status[], integer, timestamptz, uuid, integer) from public, anon;
revoke all on function public.admin_account(uuid) from public, anon;
revoke all on function public.admin_suspend_account(uuid, text) from public, anon;
revoke all on function public.admin_unsuspend_account(uuid, text) from public, anon;
revoke all on function public.admin_hide_listing(uuid, text) from public, anon;
revoke all on function public.admin_unhide_listing(uuid, text) from public, anon;
revoke all on function public.admin_set_report_status(uuid, public.report_status, text) from public, anon;
revoke all on function public.admin_moderation_log(bigint, uuid, integer) from public, anon;

-- Signed-in accounts may call the admin RPCs; each one rejects non-admins with `not_admin`.
grant execute on function public.admin_whoami() to authenticated;
grant execute on function public.admin_report_queue(public.report_status[], integer, timestamptz, uuid, integer) to authenticated;
grant execute on function public.admin_account(uuid) to authenticated;
grant execute on function public.admin_suspend_account(uuid, text) to authenticated;
grant execute on function public.admin_unsuspend_account(uuid, text) to authenticated;
grant execute on function public.admin_hide_listing(uuid, text) to authenticated;
grant execute on function public.admin_unhide_listing(uuid, text) to authenticated;
grant execute on function public.admin_set_report_status(uuid, public.report_status, text) to authenticated;
grant execute on function public.admin_moderation_log(bigint, uuid, integer) to authenticated;
