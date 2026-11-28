-- Transactional emails (T29): outbox triggers, send-time checks, settings, unsubscribe and the
-- inactivity warning from data retention. Runs after the earlier files, in one psql session.

-- ---------------------------------------------------------------- transactional emails (T29)
reset role;
select t.as_user(null);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000061', 'Gala@Example.com'),  -- listing owner
  ('00000000-0000-0000-0000-000000000062', 'gita@example.com'),  -- requester
  ('00000000-0000-0000-0000-000000000063', 'gerda@example.com'); -- second requester, later deleted
update public.profiles set display_name = 'User ' || right(id::text, 2), photo_path = id || '/face.jpg'
where id in ('00000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000062', '00000000-0000-0000-0000-000000000063');
-- Trusted members need an approved profile photo (photo moderation).
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
select 'profile-photos', photo_path, id, 'approved', now() from public.profiles
where id in ('00000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000062', '00000000-0000-0000-0000-000000000063');
-- They passed the sign-up gate and gave the art. 9 consent (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where id in ('00000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000062', '00000000-0000-0000-0000-000000000063');
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where id in ('00000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000062', '00000000-0000-0000-0000-000000000063');
insert into public.listings (owner_id, status, title, country_code, city)
values ('00000000-0000-0000-0000-000000000061', 'active', 'Listing a1', 'PL', 'Gdansk');
create function t.queued(p_user uuid, p_kind text) returns bigint language sql as $$
  select count(*) from public.email_outbox where user_id = p_user and kind = p_kind::public.email_kind and sent_at is null
$$;
grant execute on function t.queued(uuid, text) to authenticated;

select t.ok(t.queued('00000000-0000-0000-0000-000000000061', 'welcome') = 1 and t.queued('00000000-0000-0000-0000-000000000062', 'welcome') = 1, 'every new account gets a welcome email');

select t.as_user('00000000-0000-0000-0000-000000000061');
select t.ok(t.err('authenticated', $q$ select public.set_email_settings('en') $q$) is null, 'she sets her email language');
select t.ok(t.err('authenticated', $q$ select public.set_email_settings('de') $q$) like '%invalid_locale%', 'only uk and en');
select t.err('authenticated', $q$ insert into seen select count(*) from public.my_email_settings() where locale = 'en' and request_emails $q$);
select t.ok((select n from seen) = 1, 'and reads her settings back');
truncate seen;
select t.ok(t.err('authenticated', 'select * from public.email_outbox') like '%permission denied%', 'clients cannot read the email queue');
select t.ok(t.err('authenticated', 'select * from public.email_preferences') like '%permission denied%', 'clients cannot read preferences directly');
select t.ok(t.err('authenticated', 'select * from public.claim_email_batch(10)') like '%permission denied%', 'clients cannot claim emails');
select t.ok(t.err('authenticated', $q$ select public.enqueue_email(auth.uid(), 'welcome') $q$) like '%permission denied%', 'clients cannot queue emails');

-- A new request to her listing
select t.as_user('00000000-0000-0000-0000-000000000062');
select t.err('authenticated', $q$ select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000061'), 'Hi') $q$);
reset role;
select t.ok(t.queued('00000000-0000-0000-0000-000000000061', 'request_received') = 1, 'a new request queues an email to the owner');
create temp table claimed as select * from public.claim_email_batch(200);
select t.ok((select to_email = 'gala@example.com' and locale = 'en' and unsubscribe_token is not null
  from claimed where kind = 'request_received'), 'it goes to her lower-cased address, in her language, with an unsubscribe link');
select t.ok((select unsubscribe_token is null from claimed where kind = 'welcome' limit 1), 'account emails carry no unsubscribe link');
select t.ok(not exists (select 1 from public.claim_email_batch(200) c where c.id in (select id from claimed)), 'claimed rows are locked');
select public.finish_email_batch((select array_agg(id) from claimed where kind <> 'welcome'),
  (select array_agg(id) from claimed where kind = 'welcome'));
select t.ok(t.queued('00000000-0000-0000-0000-000000000061', 'request_received') = 0, 'sent rows are marked sent');
select t.ok((select bool_and(send_after > now()) from public.email_outbox where id in (select id from claimed where kind = 'welcome')),
  'failed rows are retried later');
update public.email_outbox set send_after = now() - interval '1 second', attempts = public.email_max_attempts()
where id in (select id from claimed where kind = 'welcome' limit 1);
select t.ok(not exists (select 1 from public.claim_email_batch(200) c
  where c.id = (select min(id) from public.email_outbox where kind = 'welcome' and attempts = public.email_max_attempts())),
  'a row stops after the last attempt');
drop table claimed;

-- One-click unsubscribe stops request emails, not account ones.
select t.ok(t.err('anon', format('select public.unsubscribe_emails(%L)',
  (select unsubscribe_token from public.email_preferences where user_id = '00000000-0000-0000-0000-000000000061'))) is null, 'the unsubscribe link works without signing in');
select t.ok(t.err('anon', $q$ select public.unsubscribe_emails(gen_random_uuid()) $q$) is null, 'an unknown link answers the same way');
select t.as_user('00000000-0000-0000-0000-000000000063');
select t.err('authenticated', $q$ select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000061'), 'Hello') $q$);
reset role;
select t.ok(not exists (select 1 from public.claim_email_batch(200) where to_email = 'gala@example.com' and kind = 'request_received'),
  'after unsubscribing she gets no request emails');
select t.ok(not exists (select 1 from public.email_outbox where user_id = '00000000-0000-0000-0000-000000000061' and kind = 'request_received' and not skipped and sent_at is null),
  'the row is skipped, not left waiting');

-- Credits receipt
insert into public.credit_ledger (user_id, delta, reason, ref_id) values ('00000000-0000-0000-0000-000000000062', 10, 'purchase', gen_random_uuid());
insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-000000000062', -1, 'request_sent');
select t.ok(t.queued('00000000-0000-0000-0000-000000000062', 'credits_purchased') = 1
  and (select (data ->> 'credits')::int from public.email_outbox where user_id = '00000000-0000-0000-0000-000000000062' and kind = 'credits_purchased') = 10,
  'a purchase (only) sends a receipt with the number of credits');

-- Listing paused by someone else vs by herself
update public.listings set status = 'hidden' where owner_id = '00000000-0000-0000-0000-000000000061';
select t.ok(t.queued('00000000-0000-0000-0000-000000000061', 'listing_paused') = 1, 'a listing hidden by a moderator emails the owner');
update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-000000000061';
select t.as_user('00000000-0000-0000-0000-000000000061');
select t.err('authenticated', $q$ update public.listings set status = 'paused' where owner_id = auth.uid() $q$);
reset role;
select t.ok(t.queued('00000000-0000-0000-0000-000000000061', 'listing_paused') = 1, 'pausing her own listing sends nothing');

-- Suspension, and a suspension lifted before the email went out
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-000000000062';
select t.ok(t.queued('00000000-0000-0000-0000-000000000062', 'account_suspended') = 1, 'a suspension emails the account');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-000000000062';
select t.ok(not exists (select 1 from public.claim_email_batch(200) where to_email = 'gita@example.com' and kind = 'account_suspended'),
  'a suspension lifted before sending is not announced');
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-000000000062';
select t.ok(t.queued('00000000-0000-0000-0000-000000000062', 'account_suspended') = 1, 'a second suspension emails again');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-000000000062';

-- No address, no email
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000064');
select t.ok(not exists (select 1 from public.claim_email_batch(200) c
  join public.email_outbox o on o.id = c.id where o.user_id = '00000000-0000-0000-0000-000000000064'),
  'an account without an email address is skipped');

-- Deleting the account: one confirmation to her old address, nothing else.
select public.enqueue_email('00000000-0000-0000-0000-000000000063', 'deletion_warning', gen_random_uuid(), '{"delete_after": "2027-06-01"}');
delete from auth.users where id = '00000000-0000-0000-0000-000000000063';
select t.ok((select count(*) from public.email_outbox where kind = 'account_deleted' and to_email = 'gerda@example.com' and user_id is null) = 1,
  'deleting an account sends one confirmation to the address she had');
select t.ok(not exists (select 1 from public.email_outbox where user_id = '00000000-0000-0000-0000-000000000063'), 'everything else queued for her is dropped');
create temp table claimed as select * from public.claim_email_batch(200) where kind = 'account_deleted';
select t.ok((select count(*) from claimed) = 1 and (select locale from claimed) = 'uk', 'and it is sent, in her language');
select public.finish_email_batch((select array_agg(id) from claimed), '{}');
update public.email_outbox set sent_at = now() - interval '8 days' where id in (select id from claimed);
select public.finish_email_batch('{}', '{}');
select t.ok(not exists (select 1 from public.email_outbox where to_email = 'gerda@example.com'),
  'her address is gone a week after the email');
drop table claimed;

-- The deletion warning comes from the retention queue; sending it starts the grace period.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000065', 'hedda@example.com');
update public.profiles set last_active_at = now() - interval '400 days' where id = '00000000-0000-0000-0000-000000000065';
select public.warn_inactive_accounts();
create temp table claimed as select * from public.claim_email_batch(200) where kind = 'deletion_warning';
select t.ok((select count(*) from claimed where to_email = 'hedda@example.com') = 1,
  'an account inactive for a year gets the deletion warning');
select t.ok((select (data ->> 'delete_after')::timestamptz between now() + interval '179 days' and now() + interval '181 days'
  from claimed where to_email = 'hedda@example.com'), 'it names the deletion date, six months ahead');
select t.ok((select notified_at is null from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-000000000065'),
  'the grace period has not started while the email is only claimed');
select public.finish_email_batch('{}', (select array_agg(id) from claimed));
select t.ok((select notified_at is null from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-000000000065'),
  'a failed send does not start it either');
update public.email_outbox set send_after = now() where id in (select id from claimed);
drop table claimed;
create temp table claimed as select * from public.claim_email_batch(200) where kind = 'deletion_warning';
select public.finish_email_batch((select array_agg(id) from claimed), '{}');
select t.ok((select notified_at is not null and notified_via = 'email' and delete_after > now() + interval '179 days'
  from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-000000000065'), 'once sent, the grace period starts');
select t.ok(not exists (select 1 from public.claim_email_batch(200) where kind = 'deletion_warning'), 'and she is warned only once');
drop table claimed;

-- Outbox retention does not depend on sending: unsent rows go too (privacy).
reset role;
insert into public.email_outbox (to_email, kind, ref_id, attempts, created_at) values
  ('gone-a@example.com', 'account_deleted', gen_random_uuid(), 5, now() - interval '30 days'),
  ('gone-b@example.com', 'account_deleted', gen_random_uuid(), 0, now() - interval '4 days'),
  ('gone-c@example.com', 'account_deleted', gen_random_uuid(), 0, now() - interval '1 hour');
insert into public.email_outbox (user_id, kind, ref_id, attempts, created_at, data) values
  ('00000000-0000-0000-0000-000000000061', 'welcome', gen_random_uuid(), public.email_max_attempts(), now() - interval '2 days', '{"t": "exhausted"}'),
  ('00000000-0000-0000-0000-000000000061', 'credits_purchased', gen_random_uuid(), 1, now() - interval '2 days', '{"t": "retrying"}'),
  ('00000000-0000-0000-0000-000000000061', 'listing_paused', gen_random_uuid(), 0, now() - interval '31 days', '{"t": "stale"}');
select public.prune_email_outbox();
select t.ok(not exists (select 1 from public.email_outbox where to_email in ('gone-a@example.com', 'gone-b@example.com')),
  'an unsent account_deleted email is pruned after 3 days, even after it used up its attempts');
select t.ok(exists (select 1 from public.email_outbox where to_email = 'gone-c@example.com'),
  'a recent one can still be sent');
select t.ok(not exists (select 1 from public.email_outbox where data ->> 't' = 'exhausted'),
  'a row that used up its attempts is pruned after a day');
select t.ok(exists (select 1 from public.email_outbox where data ->> 't' = 'retrying'), 'a row still being retried is kept');
select t.ok(not exists (select 1 from public.email_outbox where data ->> 't' = 'stale'), 'any unsent row is pruned after 30 days');
select public.finish_email_batch('{}', '{}');
select t.ok(exists (select 1 from public.email_outbox where to_email = 'gone-c@example.com'), 'a batch prunes with the same rules');
select t.ok(t.err('authenticated', 'select public.prune_email_outbox()') like '%permission denied%',
  'clients cannot run the prune');
delete from public.email_outbox where to_email = 'gone-c@example.com' or data ->> 't' = 'retrying';
