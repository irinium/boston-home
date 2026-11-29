-- The pg_cron jobs on a real Supabase database (pg_cron, pg_net and Vault), which the plain
-- PostgreSQL tests in supabase/tests cannot reach. Run by scripts/test-stack.sh inside one
-- transaction that is rolled back, so pg_net never sends the requests queued here.

create function pg_temp.ok(passed boolean, label text) returns void language plpgsql as $$
begin
  if passed is not true then raise exception 'not ok - %', label; end if;
  raise notice 'ok - %', label;
end $$;

-- Runs a job's command as pg_cron would; returns the error message, or null when it succeeded.
create function pg_temp.run_job(p_job text) returns text language plpgsql as $$
declare
  cmd text := (select command from cron.job where jobname = p_job);
begin
  if cmd is null then return 'no such job'; end if;
  execute cmd;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- Every job the migrations schedule, with its schedule. A new, renamed or dropped job must be
-- added here on purpose.
create temp table expected_jobs (jobname text primary key, schedule text not null);
insert into expected_jobs values
  ('complete-past-meetings', '*/30 * * * *'),
  ('expire-stale-requests', '15 * * * *'),
  ('health-check', '*/5 * * * *'),
  ('minimize-ended-requests', '20 3 * * *'),
  ('moderator-alerts', '* * * * *'),
  ('notify', '* * * * *'),
  ('photo-hash', '* * * * *'),
  ('prune-email-outbox', '17 * * * *'),
  ('retention-cleanup', '40 3 * * *'),
  ('send-emails', '* * * * *'),
  ('video-cleanup', '* * * * *'),
  ('warn-inactive-accounts', '30 3 * * *');

select pg_temp.ok(
  not exists (
    (select jobname, schedule from expected_jobs except select jobname, schedule from cron.job)
    union all
    (select jobname, schedule from cron.job except select jobname, schedule from expected_jobs)
  ),
  'the migrations schedule exactly the expected jobs');
select pg_temp.ok((select bool_and(active and username = 'postgres') from cron.job), 'every job is active and runs as postgres');

-- Without the Vault secrets, the jobs that call a function fail loudly (health-check reports
-- failed cron runs) instead of posting to a broken URL.
delete from vault.secrets where name in ('project_url', 'notify_secret', 'health_check_secret', 'retention_cleanup_secret',
  'send_emails_secret', 'video_cleanup_secret', 'photo_hash_secret', 'moderator_alerts_secret');
select pg_temp.ok(pg_temp.run_job('send-emails') like '%Vault secret project_url or send_emails_secret is missing%', 'send-emails fails without its secrets');
select pg_temp.ok(pg_temp.run_job('video-cleanup') like '%Vault secret project_url or video_cleanup_secret is missing%', 'video-cleanup fails without its secrets');
select pg_temp.ok(pg_temp.run_job('photo-hash') like '%Vault secret project_url or photo_hash_secret is missing%', 'photo-hash fails without its secrets');

-- The database-only jobs run as they are.
select pg_temp.ok(pg_temp.run_job(j) is null, j || ' runs')
from unnest(array['complete-past-meetings', 'expire-stale-requests', 'minimize-ended-requests', 'prune-email-outbox',
  'warn-inactive-accounts']) as j;

-- No work queued (the seed accounts may have queued some; all of this is rolled back).
delete from public.email_outbox;
delete from public.notification_outbox;
delete from public.moderator_alerts;
delete from public.video_room_closures;
delete from public.photo_reviews where status = 'pending';
delete from public.inactivity_warnings;

-- With the secrets in Vault, every job runs.
select vault.create_secret('http://functions.test', 'project_url');
select vault.create_secret('s-' || n, n) from unnest(array['notify_secret', 'health_check_secret', 'retention_cleanup_secret',
  'send_emails_secret', 'video_cleanup_secret', 'photo_hash_secret', 'moderator_alerts_secret']) as n;
create temp table queued_before as select coalesce(max(id), 0) as id from net.http_request_queue;
select pg_temp.ok(pg_temp.run_job(jobname) is null, jobname || ' runs with the Vault secrets') from expected_jobs order by jobname;

-- health-check posts on every run, to its function with its own secret.
create temp table queued as
  select url, headers ->> 'Authorization' as auth from net.http_request_queue where id > (select id from queued_before);
select pg_temp.ok(exists (select 1 from queued where url = 'http://functions.test/functions/v1/health-check'
                                                and auth = 'Bearer s-health_check_secret'),
  'health-check posts to its function with its secret');

-- The conditional ones post only when there is work.
select pg_temp.ok(not exists (select 1 from queued where url like '%/' || f), f || ' does not post when nothing is due')
from unnest(array['notify', 'retention-cleanup', 'send-emails', 'video-cleanup', 'photo-hash', 'moderator-alerts']) as f;

-- And once there is work, they post with their own secret (send-emails as the example).
insert into public.email_outbox (to_email, kind)
values ('someone@example.com', (select enum_range(null::public.email_kind))[1]);
select pg_temp.ok(pg_temp.run_job('send-emails') is null, 'send-emails runs with an email due');
select pg_temp.ok(exists (select 1 from net.http_request_queue
                          where id > (select id from queued_before)
                            and url = 'http://functions.test/functions/v1/send-emails'
                            and headers ->> 'Authorization' = 'Bearer s-send_emails_secret'),
  'send-emails posts to its function with its secret when an email is due');
