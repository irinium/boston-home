-- Monitoring (T47): one health report that the health-check Edge Function reads every five
-- minutes and turns into alerts (docs/monitoring.md). It returns counts and job names only:
-- no user ids, addresses or message contents.

create function public.health_report() returns jsonb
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
    )
  );
end $$;
revoke all on function public.health_report() from public, anon, authenticated;
grant execute on function public.health_report() to service_role;

-- Run health-check every five minutes where pg_cron, pg_net and Vault exist (Supabase). It reads
-- the Vault secrets `project_url` (shared with video-cleanup) and `health_check_secret`.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_namespace where nspname = 'vault') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('health-check', '*/5 * * * *', $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/health-check',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'health_check_secret')
        )
      )
    $job$);
  end if;
end $$;
