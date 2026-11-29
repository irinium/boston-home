-- Moderator alerts (T45): email every moderator when a serious report arrives, and again when one
-- is still open 18 hours later, so the 24-hour response target holds.
--
-- Rules:
--   * Only serious reports (is_serious_report_reason) raise alerts: one when the report is filed
--     (`new_report`) and one reminder when it is still open or reviewing after 18 hours
--     (`overdue_report`). Each report gets each kind at most once.
--   * The email carries no member data: no names, reason, text or ids of members. It says that a
--     serious report is waiting, since when, by when to respond, and links the admin panel.
--   * Recipients are the staff accounts in admin_users with an email address and not suspended. With
--     no recipient nothing is claimed, so alerts wait until a moderator exists.
--   * An alert for a report that was resolved or dismissed before sending is dropped.
--   * Everything here is service-role only; clients have no access.

create table public.moderator_alerts (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.reports (id) on delete cascade,
  kind text not null check (kind in ('new_report', 'overdue_report')),
  report_created_at timestamptz not null,
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  sent_at timestamptz,
  unique (report_id, kind)
);
create index moderator_alerts_due_idx on public.moderator_alerts (next_attempt_at) where sent_at is null;

alter table public.moderator_alerts enable row level security;
revoke all on public.moderator_alerts from public, anon, authenticated;

-- The response target and when the reminder goes out, in one place.
create function public.report_response_target() returns interval
language sql immutable set search_path = '' as $$ select interval '24 hours' $$;

create function public.report_reminder_after() returns interval
language sql immutable set search_path = '' as $$ select interval '18 hours' $$;

-- Failed sends retry after 2, 4, 8 and then every 15 minutes for as long as the report is open:
-- a serious report must never go quiet because email was down for a while.
create function public.moderator_alert_retry_after(p_attempts integer) returns interval
language sql immutable set search_path = '' as $$
  select make_interval(mins => least(power(2, least(greatest(p_attempts, 1), 4))::integer, 15))
$$;

-- A serious report queues its alert in the same transaction as the report.
create function public.queue_new_report_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_serious_report_reason(new.reason) then
    insert into public.moderator_alerts (report_id, kind, report_created_at)
    values (new.id, 'new_report', new.created_at)
    on conflict (report_id, kind) do nothing;
  end if;
  return new;
end $$;

create trigger reports_moderator_alert after insert on public.reports
  for each row execute function public.queue_new_report_alert();

-- Queues one reminder per serious report still waiting after report_reminder_after().
create function public.queue_overdue_report_alerts() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  queued integer;
begin
  insert into public.moderator_alerts (report_id, kind, report_created_at)
  select r.id, 'overdue_report', r.created_at
  from public.reports r
  where r.status in ('open', 'reviewing')
    and public.is_serious_report_reason(r.reason)
    and r.created_at <= now() - public.report_reminder_after()
  on conflict (report_id, kind) do nothing;
  get diagnostics queued = row_count;
  return queued;
end $$;

-- Staff addresses that receive alerts.
create function public.moderator_alert_recipients() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct lower(u.email) order by lower(u.email)), '{}')
  from public.admin_users a
  join auth.users u on u.id = a.user_id
  left join public.profiles p on p.id = a.user_id
  where u.email is not null and u.email <> '' and coalesce(p.is_suspended, false) = false;
$$;

-- True when pg_cron should call the moderator-alerts function.
create function public.moderator_alerts_due() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.moderator_alerts m
    where m.sent_at is null
      and m.next_attempt_at <= now()
      and (m.locked_until is null or m.locked_until < now())
  ) and cardinality(public.moderator_alert_recipients()) > 0;
$$;

-- Claims due alerts for 10 minutes and returns them with the recipients and the deadline.
create function public.claim_moderator_alerts(p_limit integer)
returns table (id bigint, kind text, report_created_at timestamptz, respond_by timestamptz, recipients text[])
language plpgsql security definer set search_path = '' as $$
declare
  staff text[] := public.moderator_alert_recipients();
begin
  -- Reports already handled need no alert.
  delete from public.moderator_alerts m
  using public.reports r
  where r.id = m.report_id and m.sent_at is null and r.status not in ('open', 'reviewing');

  if cardinality(staff) = 0 then
    return;
  end if;

  return query
  with due as (
    select m.id from public.moderator_alerts m
    where m.sent_at is null
      and m.next_attempt_at <= now()
      and (m.locked_until is null or m.locked_until < now())
    order by m.report_created_at, m.id
    limit greatest(p_limit, 0)
    for update skip locked
  ), claimed as (
    update public.moderator_alerts m
    set locked_until = now() + interval '10 minutes', attempts = m.attempts + 1
    from due where m.id = due.id
    returning m.id, m.kind, m.report_created_at
  )
  select c.id, c.kind, c.report_created_at, c.report_created_at + public.report_response_target(), staff
  from claimed c
  order by c.report_created_at, c.id;
end $$;

-- Records the outcome: sent alerts are done, failed ones retry (moderator_alert_retry_after).
create function public.finish_moderator_alerts(p_sent bigint[], p_retry bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.moderator_alerts
  set sent_at = now(), locked_until = null
  where id = any (coalesce(p_sent, '{}')) and sent_at is null;

  update public.moderator_alerts
  set locked_until = null, next_attempt_at = now() + public.moderator_alert_retry_after(attempts)
  where id = any (coalesce(p_retry, '{}')) and sent_at is null;

  perform public.prune_moderator_alerts();
end $$;

-- Sent alerts are kept for 7 days. Unsent alerts live until the report is handled (see claim).
create function public.prune_moderator_alerts() returns void
language sql security definer set search_path = '' as $$
  delete from public.moderator_alerts
  where sent_at is not null and sent_at < now() - interval '7 days';
$$;

revoke all on function
  public.queue_new_report_alert(),
  public.queue_overdue_report_alerts(),
  public.moderator_alert_recipients(),
  public.moderator_alerts_due(),
  public.claim_moderator_alerts(integer),
  public.finish_moderator_alerts(bigint[], bigint[]),
  public.prune_moderator_alerts()
from public, anon, authenticated;
grant execute on function
  public.queue_overdue_report_alerts(),
  public.moderator_alert_recipients(),
  public.moderator_alerts_due(),
  public.claim_moderator_alerts(integer),
  public.finish_moderator_alerts(bigint[], bigint[]),
  public.prune_moderator_alerts()
to service_role;

-- health_report() from 20270125000000_monitoring.sql, plus moderator_alert_backlog. It counts
-- alerts whatever the cause: moderator-alerts not running, Resend failing, or no moderator address.
create or replace function public.health_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  failures jsonb := '[]';
begin
  -- pg_cron exists only on Supabase; elsewhere (tests, local Postgres) there is nothing to read.
  if to_regclass('cron.job_run_details') is not null and to_regclass('cron.job') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('job', j.jobname, 'failures', f.n, 'last_error', left(f.msg, 300))
                                order by j.jobname), '[]')
      from (
        select d.jobid, count(*) as n, (array_agg(d.return_message order by d.end_time desc))[1] as msg
        from cron.job_run_details d
        where d.status = 'failed' and d.end_time > now() - interval '15 minutes'
        group by d.jobid
      ) f
      join cron.job j on j.jobid = f.jobid
    $q$ into failures;
  end if;

  return jsonb_build_object(
    'cron_failures', failures,
    -- Video rooms that should have been closed more than 5 minutes ago.
    'stale_room_closures', public.stale_room_closures(),
    -- Pushes due for more than 10 minutes and still not sent or dropped.
    'push_backlog', (
      select count(*) from public.notification_outbox
      where sent_at is null and send_after < now() - interval '10 minutes'
    ),
    -- Emails due for more than 10 minutes that still have attempts left.
    'email_backlog', (
      select count(*) from public.email_outbox
      where sent_at is null and send_after < now() - interval '10 minutes'
        and attempts < public.email_max_attempts()
    ),
    -- Emails that used up their attempts in the last day.
    'email_failed', (
      select count(*) from public.email_outbox
      where sent_at is null and attempts >= public.email_max_attempts()
        and created_at > now() - interval '1 day'
    ),
    -- New photos the hasher has not touched after 10 minutes (photo moderation).
    'photo_hash_backlog', (
      select count(*) from public.photo_reviews
      where status = 'pending' and phash is null and hash_attempts = 0
        and created_at < now() - interval '10 minutes'
    ),
    -- Serious-report alerts still unsent 15 minutes after they were queued (moderator alerts).
    'moderator_alert_backlog', (
      select count(*) from public.moderator_alerts m
      join public.reports r on r.id = m.report_id
      where m.sent_at is null and m.created_at < now() - interval '15 minutes'
        and r.status in ('open', 'reviewing')
    )
  );
end $$;
revoke all on function public.health_report() from public, anon, authenticated;
grant execute on function public.health_report() to service_role;

-- Every minute where pg_cron, pg_net and Vault exist (Supabase): queue reminders, then call the
-- moderator-alerts function only when something is due. Vault secrets: `project_url` and
-- `moderator_alerts_secret`.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_namespace where nspname = 'vault') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('moderator-alerts', '* * * * *', $job$
      do $run$
      declare
        base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
        secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'moderator_alerts_secret');
      begin
        perform public.queue_overdue_report_alerts();
        if public.moderator_alerts_due() then
          if base is null or secret is null then
            raise exception 'moderator-alerts: Vault secret project_url or moderator_alerts_secret is missing';
          end if;
          perform net.http_post(
            url := base || '/functions/v1/moderator-alerts',
            headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret)
          );
        end if;
      end $run$
    $job$);
  end if;
end $$;
