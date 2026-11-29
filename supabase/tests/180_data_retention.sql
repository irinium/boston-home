-- Data retention: minimising ended requests, inactivity warnings and the notice queue, holds and deletion.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- data retention
reset role;
select t.as_user(null);
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000c1'),  -- dora: inactive for a year
  ('00000000-0000-0000-0000-0000000000c2'),  -- dana: inactive, but comes back during the warning
  ('00000000-0000-0000-0000-0000000000c3');  -- dina: active
update public.profiles set display_name = 'Dora', last_active_at = now() - interval '370 days'
  where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set display_name = 'Dana', last_active_at = now() - interval '370 days'
  where id = '00000000-0000-0000-0000-0000000000c2';
update public.profiles set display_name = 'Dina' where id = '00000000-0000-0000-0000-0000000000c3';

select t.ok((select count(*) from public.profiles where last_active_at > now() - interval '1 minute'
  and id = '00000000-0000-0000-0000-00000000000a') = 1, 'existing accounts start counting from now');

select t.ok(t.err('authenticated', 'select public.warn_inactive_accounts()') like '%permission denied%',
  'clients cannot run the retention jobs');
select t.ok(t.err('authenticated', 'select public.minimize_ended_requests()') like '%permission denied%',
  'nor minimise requests');
select t.ok(t.err('authenticated', 'select * from public.inactive_accounts_due()') like '%permission denied%',
  'nor list accounts due for deletion');

-- Nobody has crossed the warning line yet (12 months).
update public.profiles set last_active_at = now() - interval '360 days'
  where id in ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2');
select t.ok(public.warn_inactive_accounts() = 0, 'no warning before 12 months of inactivity');
update public.profiles set last_active_at = now() - interval '370 days'
  where id in ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2');
select t.ok(public.warn_inactive_accounts() = 2, 'accounts inactive for 12 months are warned');
select t.ok(public.warn_inactive_accounts() = 0, 'each account is warned once');
select t.ok((select delete_after is null and notified_at is null
  from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-0000000000c1'),
  'a warning names no deletion date until the notice went out');
select t.ok(not exists (select 1 from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-0000000000c3'),
  'active accounts get no warning');
select t.ok((select count(*) from public.inactivity_notices_due()) = 2
  and (select bool_and(delete_after between now() + interval '179 days' and now() + interval '181 days')
       from public.inactivity_notices_due()),
  'both emails are queued, naming a date 6 months ahead');
select t.ok((select d between now() + interval '179 days' and now() + interval '181 days'
  from (select public.mark_inactivity_notified('00000000-0000-0000-0000-0000000000c2', 'email') as d offset 0) x),
  'marking the email sent starts the 6-month grace period');
select t.ok(public.mark_inactivity_notified('00000000-0000-0000-0000-0000000000c2', 'email') is null,
  'a notice is marked sent once');
select t.ok(array(select user_id from public.inactivity_notices_due()) = array['00000000-0000-0000-0000-0000000000c1'::uuid],
  'only the unsent notice is still due');
select t.ok(t.err('postgres', $q$ select public.mark_inactivity_notified('00000000-0000-0000-0000-0000000000c1', 'sms') $q$)
  like '%notified_via%', 'notices go out by email or push only');

create temp table rt (v jsonb);
grant select, insert on rt to authenticated, service_role;
select t.as_user('00000000-0000-0000-0000-0000000000c1');
select t.err('authenticated', $q$ insert into rt select to_jsonb(count(*)) from public.inactivity_warnings $q$);
select t.ok((select v::int = 1 from rt), 'she sees only her own warning');
truncate rt;
select t.ok(t.err('authenticated', $q$ select public.mark_inactivity_notified('00000000-0000-0000-0000-0000000000c1', 'email') $q$)
  like '%permission denied%', 'clients cannot mark a notice sent');
select t.ok(t.err('authenticated', $q$ select * from public.inactivity_notices_due() $q$) like '%permission denied%',
  'nor list due notices');

-- Dana comes back: the app calls touch_activity, which cancels the warning and reports it.
select t.as_user('00000000-0000-0000-0000-0000000000c2');
select t.err('authenticated', $q$ insert into rt select to_jsonb(public.touch_activity()) $q$);
select t.ok((select v is not null and v <> 'null'::jsonb from rt), 'opening the app reports the cancelled deletion');
truncate rt;
select t.ok(not exists (select 1 from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-0000000000c2')
  and (select last_active_at > now() - interval '1 minute' from public.profiles where id = '00000000-0000-0000-0000-0000000000c2'),
  'and marks her active, so the account is kept');
select t.err('authenticated', $q$ insert into rt select to_jsonb(public.touch_activity()) $q$);
select t.ok((select v is null from rt), 'with no warning, touch_activity returns null');
truncate rt;
select t.ok(t.err('anon', 'select public.touch_activity()') like '%permission denied%', 'guests cannot touch activity');

reset role;
select t.as_user(null);
-- Dora was never told: however old the warning, she is not deleted.
update public.inactivity_warnings set warned_at = now() - interval '90 days'
  where user_id = '00000000-0000-0000-0000-0000000000c1';
select t.ok(not exists (select 1 from public.inactive_accounts_due())
  and not public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1'),
  'an account that was never notified is never due');
select public.mark_inactivity_notified('00000000-0000-0000-0000-0000000000c1', 'email');
select t.ok(not exists (select 1 from public.inactive_accounts_due()), 'nothing is due during the grace period');
update public.inactivity_warnings set notified_at = now() - interval '181 days', delete_after = now() - interval '1 day'
  where user_id = '00000000-0000-0000-0000-0000000000c1';
select t.ok(array(select public.inactive_accounts_due()) = array['00000000-0000-0000-0000-0000000000c1'::uuid],
  'after the grace period without activity the account is due');
select t.ok(public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1'), 'the re-check agrees');
update public.profiles set last_active_at = now() where id = '00000000-0000-0000-0000-0000000000c1';
select t.ok(not public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1')
  and not exists (select 1 from public.inactive_accounts_due()), 'activity after the warning keeps the account');
update public.profiles set last_active_at = now() - interval '550 days' where id = '00000000-0000-0000-0000-0000000000c1';
select t.ok(t.err('service_role', $q$ select public.inactive_accounts_due(10) $q$) is null
  and t.err('service_role', $q$ select public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1') $q$) is null
  and t.err('service_role', $q$ select * from public.inactivity_notices_due(10) $q$) is null,
  'the service role can read the due lists');

-- Accounts on hold are neither warned, notified nor deleted.
select t.ok(not public.retention_hold('00000000-0000-0000-0000-0000000000c1'), 'Dora is not on hold');
select t.ok(public.retention_hold('00000000-0000-0000-0000-0000000000ff'), 'an unknown account counts as held');
update public.profiles set is_suspended = true, suspended_reason = 'test' where id = '00000000-0000-0000-0000-0000000000c1';
select t.ok(not exists (select 1 from public.inactive_accounts_due())
  and not public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1'), 'a suspended account is kept');
update public.profiles set is_suspended = false, suspended_reason = null where id = '00000000-0000-0000-0000-0000000000c1';

insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-0000000000c1', 40, 'purchase');
select t.ok(public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1'),
  'purchased credits do not hold the account (they are lost, as the Terms say)');
delete from public.credit_ledger where user_id = '00000000-0000-0000-0000-0000000000c1';

insert into public.reports (reporter_id, reported_id, reason, status)
  values ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c1', 'fake', 'open');
select t.ok(not public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1'), 'an open report about her holds the account');
update public.reports set status = 'resolved' where reported_id = '00000000-0000-0000-0000-0000000000c1';
select t.ok(public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1'), 'a resolved one does not');
insert into public.reports (reporter_id, reported_id, reason, status)
  values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c3', 'fake', 'reviewing');
select t.ok(not public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c1'), 'nor does a report she filed that is under review');
delete from public.reports where '00000000-0000-0000-0000-0000000000c1' in (reporter_id, reported_id);
delete from public.blocks where '00000000-0000-0000-0000-0000000000c1' in (blocker_id, blocked_id);

-- Staff from the moderation panel never use the app, so they are held too.
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c9');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-0000000000c9');
update public.profiles set last_active_at = now() - interval '600 days' where id = '00000000-0000-0000-0000-0000000000c9';
select t.ok(public.retention_hold('00000000-0000-0000-0000-0000000000c9'), 'a moderator account is on hold');
select t.ok(public.warn_inactive_accounts() = 0
  and not exists (select 1 from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-0000000000c9'),
  'so a moderator is never warned for inactivity');
insert into public.inactivity_warnings (user_id, warned_at, notified_at, notified_via, delete_after)
  values ('00000000-0000-0000-0000-0000000000c9', now() - interval '200 days', now() - interval '190 days', 'email', now() - interval '1 day');
select t.ok(not public.is_due_for_deletion('00000000-0000-0000-0000-0000000000c9')
  and not exists (select 1 from public.inactive_accounts_due() d where d = '00000000-0000-0000-0000-0000000000c9'),
  'nor deleted, even with a warning that ran out');
delete from public.inactivity_warnings where user_id = '00000000-0000-0000-0000-0000000000c9';

update public.profiles set last_active_at = now() - interval '370 days', is_suspended = true
  where id = '00000000-0000-0000-0000-0000000000c3';
select t.ok(public.warn_inactive_accounts() = 0, 'a held account gets no warning');
update public.profiles set last_active_at = now(), is_suspended = false where id = '00000000-0000-0000-0000-0000000000c3';

-- Ended requests are minimised 30 days after they ended; the record of contact stays.
-- Requests reach only listings whose owner gave the art. 9 consent (190_community_rules.sql).
insert into public.listing_consents (user_id, policy_version) values ('00000000-0000-0000-0000-0000000000c3', 1);
insert into public.listings (owner_id, status, title, country_code, city)
  values ('00000000-0000-0000-0000-0000000000c3', 'draft', 'Dina listing', 'CH', 'Luzern');
insert into public.connection_requests (listing_id, owner_id, requester_id, message, status, created_at, responded_at)
select l.id, l.owner_id, v.requester, 'Hello Dina', v.status::public.request_status, now() - v.age, now() - v.age
from public.listings l, (values
  ('00000000-0000-0000-0000-0000000000c1'::uuid, 'declined', interval '31 days'),
  ('00000000-0000-0000-0000-0000000000c2'::uuid, 'expired', interval '40 days'),
  ('00000000-0000-0000-0000-00000000000a'::uuid, 'declined', interval '5 days'),
  ('00000000-0000-0000-0000-00000000000b'::uuid, 'accepted', interval '90 days'),
  ('00000000-0000-0000-0000-00000000000c'::uuid, 'declined', interval '60 days')
) as v(requester, status, age)
where l.owner_id = '00000000-0000-0000-0000-0000000000c3';
-- Dina met Carla, then blocked her (which declines the request) and reported her: under review.
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, status)
select id, owner_id, requester_id, now() - interval '61 days', now() - interval '61 days' + interval '30 minutes', 'completed'
from public.connection_requests where owner_id = '00000000-0000-0000-0000-0000000000c3'
  and requester_id = '00000000-0000-0000-0000-00000000000c';
insert into public.reports (reporter_id, reported_id, meeting_id, reason, status)
select '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-00000000000c', m.id, 'harassment', 'reviewing'
from public.meetings m where m.owner_id = '00000000-0000-0000-0000-0000000000c3';

select t.ok(public.minimize_ended_requests() >= 2, 'old ended requests are minimised');
select t.ok(public.minimize_ended_requests() = 0, 'once');
select t.ok((select count(*) from public.connection_requests where owner_id = '00000000-0000-0000-0000-0000000000c3') = 5,
  'every request stays as the record that the two dealt with each other');
select t.ok((select array_agg(requester_id order by requester_id) from public.connection_requests
  where owner_id = '00000000-0000-0000-0000-0000000000c3' and message = '')
  = array['00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2']::uuid[],
  'only the old ended ones lose their message');
select t.ok((select message = 'Hello Dina' from public.connection_requests where owner_id = '00000000-0000-0000-0000-0000000000c3'
  and requester_id = '00000000-0000-0000-0000-00000000000c'), 'a request under a report under review is kept as it was');
select t.ok((select meeting_id is not null from public.reports where reporter_id = '00000000-0000-0000-0000-0000000000c3'),
  'and the report still points at the meeting');
select t.ok(not exists (select 1 from public.connection_requests where status in ('declined', 'expired', 'withdrawn')
  and message <> '' and coalesce(responded_at, created_at) < now() - interval '30 days'
  and id not in (select r.id from public.connection_requests r join public.meetings m on m.request_id = r.id
                 join public.reports rep on rep.meeting_id = m.id where rep.status in ('open', 'reviewing'))),
  'no other ended request older than 30 days keeps its message');

-- A serious report by someone she dealt with still suspends at once after minimising.
insert into public.reports (reporter_id, reported_id, reason)
  values ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c2', 'threat');
select t.ok((select is_suspended from public.profiles where id = '00000000-0000-0000-0000-0000000000c2'),
  'a threat report from a past contact suspends the account at once');

-- Undo: Dana is unsuspended again for any later file.
update public.profiles set is_suspended = false, suspended_reason = null where id = '00000000-0000-0000-0000-0000000000c2';
