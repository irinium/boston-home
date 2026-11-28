-- Data retention (GDPR art. 5(1)(e), storage limitation).
--
-- 1. Ended requests are minimised 30 days after they ended: the message is cleared, and the row
--    stays as the record that the two women dealt with each other (blocking, the "met before"
--    check and the immediate suspension in `after_report` rely on it). A request that an open or
--    reviewing report points at is left untouched as evidence.
-- 2. After 12 months without activity the account gets a warning row (`inactivity_warnings`),
--    which is the queue the transactional emails (T29) send the warning from. The 6-month grace
--    period starts only once the email really went out (`mark_inactivity_notified` sets
--    `notified_at` and the deletion date); an account that was never told is never deleted.
--    If she opens the app before that date the warning is cleared and the account is kept.
--    Unused credits, purchased ones included, are deleted with the account (see the Terms).
-- 3. Accounts on hold are never warned or deleted: suspended accounts, accounts with an open or
--    reviewing report (filed by or about them), and staff (`admin_users`).
--
-- Requests are minimised in SQL. Deletions run in the `retention-cleanup` Edge Function,
-- because photos must be removed through the Storage API.

alter table public.app_settings
  add column retention_request_days integer not null default 30 check (retention_request_days > 0),
  add column retention_inactive_days integer not null default 365 check (retention_inactive_days > 0),
  -- after the warning email went out
  add column retention_grace_days integer not null default 180 check (retention_grace_days > 0);

-- Existing accounts start counting from this migration, never from their sign-up date.
alter table public.profiles add column last_active_at timestamptz not null default now();
create index profiles_last_active_idx on public.profiles (last_active_at);

create table public.inactivity_warnings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  warned_at timestamptz not null default now(),
  -- when and how the notice really went out; null until then
  notified_at timestamptz,
  notified_via text check (notified_via in ('email', 'push')),
  -- notified_at + retention_grace_days; null (never due) until she was notified
  delete_after timestamptz,
  constraint inactivity_warning_notified check (
    (notified_at is null and notified_via is null and delete_after is null)
    or (notified_at is not null and notified_via is not null and delete_after > notified_at))
);
alter table public.inactivity_warnings enable row level security;
revoke all on public.inactivity_warnings from anon, authenticated;
grant select on public.inactivity_warnings to authenticated;
create policy inactivity_warnings_select on public.inactivity_warnings for select to authenticated
  using (user_id = auth.uid());

-- Called by the app when she opens it. Writes at most once an hour. Returns the deletion date
-- of a warning it just cancelled (so the app can tell her the account is kept), otherwise null.
create function public.touch_activity() returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cancelled timestamptz;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.profiles set last_active_at = now()
  where id = me and last_active_at < now() - interval '1 hour';
  delete from public.inactivity_warnings where user_id = me returning delete_after into cancelled;
  return cancelled;
end $$;

-- Accounts that must not be removed for inactivity (see 3. above). Moderators use the admin panel,
-- never the app, so they would otherwise look inactive. An unknown id counts as held.
create function public.retention_hold(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.is_suspended
        or exists (select 1 from public.reports r
                   where (r.reported_id = p.id or r.reporter_id = p.id) and r.status in ('open', 'reviewing'))
        or exists (select 1 from public.admin_users a where a.user_id = p.id)
    from public.profiles p where p.id = p_user
  ), true);
$$;

create function public.minimize_ended_requests() returns integer
language sql security definer set search_path = '' as $$
  with done as (
    update public.connection_requests r
    set message = ''
    from public.app_settings s
    where r.status in ('declined', 'expired', 'withdrawn')
      and r.message <> ''
      and coalesce(r.responded_at, r.created_at) < now() - make_interval(days => s.retention_request_days)
      and not exists (
        select 1 from public.reports rep
        left join public.meetings m on m.id = rep.meeting_id
        where rep.status in ('open', 'reviewing') and (rep.request_id = r.id or m.request_id = r.id))
    returning 1
  )
  select count(*)::integer from done;
$$;

-- Accounts inactive for 12 months get one warning each (idempotent).
create function public.warn_inactive_accounts() returns integer
language sql security definer set search_path = '' as $$
  with warned as (
    insert into public.inactivity_warnings (user_id)
    select p.id
    from public.profiles p, public.app_settings s
    where p.last_active_at < now() - make_interval(days => s.retention_inactive_days)
      and not public.retention_hold(p.id)
    on conflict (user_id) do nothing
    returning 1
  )
  select count(*)::integer from warned;
$$;

-- The email queue (T29): warnings whose notice has not gone out yet, oldest first, with the
-- earliest deletion date the email may name (the real date is set when it is marked sent, so it
-- is never earlier).
create function public.inactivity_notices_due(p_limit integer default 50)
returns table (user_id uuid, delete_after timestamptz)
language sql stable security definer set search_path = '' as $$
  select w.user_id, now() + make_interval(days => s.retention_grace_days)
  from public.inactivity_warnings w
  join public.profiles p on p.id = w.user_id
  cross join public.app_settings s
  where w.notified_at is null and p.last_active_at <= w.warned_at and not public.retention_hold(w.user_id)
  order by w.warned_at
  limit least(greatest(p_limit, 1), 200);
$$;

-- Called by the sender once the email (or push) really went out: starts the grace period.
-- Returns the deletion date, or null when there is no warning waiting for a notice.
create function public.mark_inactivity_notified(p_user uuid, p_via text) returns timestamptz
language sql security definer set search_path = '' as $$
  update public.inactivity_warnings w
  set notified_at = now(), notified_via = p_via,
      delete_after = now() + make_interval(days => s.retention_grace_days)
  from public.app_settings s
  where w.user_id = p_user and w.notified_at is null
  returning w.delete_after;
$$;

-- Accounts that were notified and stayed inactive through the grace period, oldest first.
create function public.inactive_accounts_due(p_limit integer default 50) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select w.user_id
  from public.inactivity_warnings w
  join public.profiles p on p.id = w.user_id
  where w.delete_after < now() and p.last_active_at <= w.warned_at and not public.retention_hold(w.user_id)
  order by w.delete_after
  limit least(greatest(p_limit, 1), 200);
$$;

-- Re-checked right before each deletion, so an account that came back during the run is kept.
create function public.is_due_for_deletion(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.inactivity_warnings w
    join public.profiles p on p.id = w.user_id
    where w.user_id = p_user and w.delete_after < now() and p.last_active_at <= w.warned_at
  ) and not public.retention_hold(p_user);
$$;

revoke all on function public.touch_activity() from public, anon, authenticated;
revoke all on function public.retention_hold(uuid) from public, anon, authenticated;
revoke all on function public.minimize_ended_requests() from public, anon, authenticated;
revoke all on function public.warn_inactive_accounts() from public, anon, authenticated;
revoke all on function public.inactivity_notices_due(integer) from public, anon, authenticated;
revoke all on function public.mark_inactivity_notified(uuid, text) from public, anon, authenticated;
revoke all on function public.inactive_accounts_due(integer) from public, anon, authenticated;
revoke all on function public.is_due_for_deletion(uuid) from public, anon, authenticated;
grant execute on function public.touch_activity() to authenticated;
grant execute on function public.inactivity_notices_due(integer) to service_role;
grant execute on function public.mark_inactivity_notified(uuid, text) to service_role;
grant execute on function public.inactive_accounts_due(integer) to service_role;
grant execute on function public.is_due_for_deletion(uuid) to service_role;

-- Daily jobs where pg_cron exists (Supabase). Deletions run in the Edge Function,
-- called with the Vault secrets `project_url` and `retention_cleanup_secret` (see README).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('minimize-ended-requests', '20 3 * * *', 'select public.minimize_ended_requests()');
    perform cron.schedule('warn-inactive-accounts', '30 3 * * *', 'select public.warn_inactive_accounts()');
    if exists (select 1 from pg_available_extensions where name = 'pg_net')
       and exists (select 1 from pg_namespace where nspname = 'vault') then
      create extension if not exists pg_net;
      perform cron.schedule('retention-cleanup', '40 3 * * *', $job$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/retention-cleanup',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'retention_cleanup_secret')
          )
        )
        where exists (select 1 from public.inactivity_warnings where delete_after < now())
      $job$);
    end if;
  end if;
end $$;
