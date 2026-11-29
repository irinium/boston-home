-- Monitoring (T47): the health report counts what is stuck and is readable by the service role
-- only. Runs after the earlier files, in one psql session; counts are compared with a baseline.

-- ---------------------------------------------------------------- monitoring (T47)
reset role;
create temp table health_base as select public.health_report() as r;
create function t.health_delta(p_key text) returns bigint language sql as $$
  select (public.health_report() ->> p_key)::bigint - ((select r from health_base) ->> p_key)::bigint
$$;

select t.ok((select r -> 'cron_failures' from health_base) = '[]'::jsonb, 'no cron schema locally, so no cron failures');
select t.ok((select r from health_base) ?& array['stale_room_closures', 'push_backlog', 'email_backlog', 'email_failed', 'photo_hash_backlog'],
  'the report has every count');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000071', 'mona@example.com');

insert into public.video_room_closures (room_name, queued_at) values
  ('t47-stale', now() - interval '6 minutes'),
  ('t47-fresh', now()),
  ('t47-closed', now() - interval '1 hour');
update public.video_room_closures set closed_at = now() where room_name = 't47-closed';
select t.ok(t.health_delta('stale_room_closures') = 1, 'a room still open 5 minutes after closing was queued counts');

insert into public.notification_outbox (user_id, kind, ref_id, send_after, sent_at) values
  ('00000000-0000-0000-0000-000000000071', 'request_received', gen_random_uuid(), now() - interval '11 minutes', null),
  ('00000000-0000-0000-0000-000000000071', 'request_received', gen_random_uuid(), now() - interval '5 minutes', null),
  ('00000000-0000-0000-0000-000000000071', 'request_accepted', gen_random_uuid(), now() - interval '1 hour', now());
select t.ok(t.health_delta('push_backlog') = 1, 'a push due for more than 10 minutes counts; a sent or recent one does not');

insert into public.email_outbox (user_id, kind, ref_id, send_after, attempts, created_at, sent_at) values
  ('00000000-0000-0000-0000-000000000071', 'listing_paused', gen_random_uuid(), now() - interval '11 minutes', 0, now() - interval '11 minutes', null),
  ('00000000-0000-0000-0000-000000000071', 'listing_paused', gen_random_uuid(), now() - interval '2 hours', public.email_max_attempts(), now() - interval '2 hours', null),
  ('00000000-0000-0000-0000-000000000071', 'listing_paused', gen_random_uuid(), now() - interval '2 days', public.email_max_attempts(), now() - interval '2 days', null),
  ('00000000-0000-0000-0000-000000000071', 'listing_paused', gen_random_uuid(), now() - interval '1 hour', 1, now() - interval '1 hour', now());
select t.ok(t.health_delta('email_backlog') = 1, 'an overdue email with attempts left counts as backlog');
select t.ok(t.health_delta('email_failed') = 1, 'an email that used up its attempts in the last day counts as failed');

insert into public.photo_reviews (bucket_id, path, owner_id, created_at, hash_attempts) values
  ('profile-photos', '00000000-0000-0000-0000-000000000071/old.jpg', '00000000-0000-0000-0000-000000000071', now() - interval '11 minutes', 0),
  ('profile-photos', '00000000-0000-0000-0000-000000000071/tried.jpg', '00000000-0000-0000-0000-000000000071', now() - interval '11 minutes', 1),
  ('profile-photos', '00000000-0000-0000-0000-000000000071/new.jpg', '00000000-0000-0000-0000-000000000071', now(), 0);
select t.ok(t.health_delta('photo_hash_backlog') = 1, 'a photo the hasher never touched after 10 minutes counts');

select t.ok(t.err('authenticated', 'select public.health_report()') like '%permission denied%', 'members cannot read the health report');
select t.ok(t.err('anon', 'select public.health_report()') like '%permission denied%', 'nor can anyone signed out');
select t.ok(t.err('service_role', 'select public.health_report()') is null, 'the service role can');

reset role;
delete from public.photo_reviews where owner_id = '00000000-0000-0000-0000-000000000071';
delete from public.email_outbox where user_id = '00000000-0000-0000-0000-000000000071';
delete from public.video_room_closures where room_name like 't47-%';
delete from auth.users where id = '00000000-0000-0000-0000-000000000071';
drop function t.health_delta(text);
drop table health_base;
