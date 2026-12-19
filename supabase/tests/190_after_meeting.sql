-- After the meeting (T17): the "Met in video" badge (D1: both women joined the call), the badge in
-- search, and the "Is everything OK?" check-in. Runs after the earlier files, in one psql session.

-- ---------------------------------------------------------------- after the meeting: badge and check-in
reset role;
update public.app_settings set paid_requests_enabled = false;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a4'), -- hana: listing owner
  ('00000000-0000-0000-0000-0000000000a5'), -- iris: requester
  ('00000000-0000-0000-0000-0000000000a6'); -- jana: another member
update public.profiles set display_name = 'User ' || right(id::text, 2), photo_path = id || '/face.jpg'
where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000a6');
-- Trusted members need an approved profile photo (photo moderation).
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
select 'profile-photos', photo_path, id, 'approved', now() from public.profiles
where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000a6');
-- They passed the sign-up gate and gave the art. 9 consent (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000a6');
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000a6');
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng)
values ('00000000-0000-0000-0000-0000000000a4', 'active', 'Listing f1', 'CZ', 'Brno', 49.19, 16.61);

select t.as_user('00000000-0000-0000-0000-0000000000a5');
select t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-0000000000a4'), 'Ahoj, let us talk about the home')
$q$);
select t.as_user('00000000-0000-0000-0000-0000000000a4');
select t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests where owner_id = auth.uid()), true)
$q$);
reset role;
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at)
select id, owner_id, requester_id, now() + interval '2 days', now() + interval '2 days 1 hour'
from public.connection_requests where owner_id = '00000000-0000-0000-0000-0000000000a4';
create temp table fm as select id from public.meetings where owner_id = '00000000-0000-0000-0000-0000000000a4';
grant select on fm to authenticated;

select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000a4'), 'a booked meeting is not a badge yet');
select t.as_user('00000000-0000-0000-0000-0000000000a5');
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 0, 'no check-in before the meeting');
truncate seen;
select t.ok(t.err('authenticated', $q$ select public.answer_meeting_checkin((select id from fm), 'ok') $q$) like '%meeting_not_found%',
  'a meeting that has not started cannot be answered');

reset role;
update public.meetings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour'
where id = (select id from fm);
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000a4') and not public.met_in_video('00000000-0000-0000-0000-0000000000a5'),
  'a booked slot that nobody joined gives no badge (two accounts of one person cannot earn it)');
update public.meetings set video_room_name = 'bh-after-meeting' where id = (select id from fm);
select t.as_user('00000000-0000-0000-0000-0000000000a5');
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 0, 'no question about a call she did not join');
truncate seen;
reset role;
select public.record_meeting_join('bh-after-meeting', '00000000-0000-0000-0000-0000000000a4', now() - interval '110 minutes');
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000a4'), 'one woman alone in the call is not a meeting');
select public.record_meeting_join('bh-after-meeting', '00000000-0000-0000-0000-0000000000a5', now() - interval '105 minutes');
select t.ok(public.met_in_video('00000000-0000-0000-0000-0000000000a4') and public.met_in_video('00000000-0000-0000-0000-0000000000a5'),
  'once both women joined the call (Daily presence), both get the badge');
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000a6'), 'no meeting, no badge');
select t.ok(t.err('authenticated', $q$ select public.met_in_video('00000000-0000-0000-0000-0000000000a4') $q$) like '%permission denied%',
  'clients cannot query the badge of any account directly');

-- Search: trusted members see the badge and can filter by it; guests see neither.
select t.as_user('00000000-0000-0000-0000-0000000000a6');
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings(p_country => 'cz') where met_in_video $q$);
select t.ok((select n from seen) = 1, 'members see the "Met in video" badge on the listing');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings(p_met_in_video => true)
  where met_in_video is not true $q$);
select t.ok((select n from seen) = 0, 'the trust filter keeps only listings with the badge');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings(p_met_in_video => true) $q$);
select t.ok((select n from seen) >= 1, 'and still finds them');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings(p_country => 'cz',
  p_sort => 'best_match', p_met_in_video => true) where met_in_video and photo_paths is null and approx_lat is null $q$);
select t.ok((select n from seen) = 1,
  'the badge works with the best-match sort, and search still returns no photo paths or coordinates');
truncate seen;
select t.as_user(null);
select t.err('anon', $q$ insert into seen select count(*) from public.search_listings(p_country => 'cz') where met_in_video is null $q$);
select t.ok((select n from seen) = 1, 'guests do not see the badge');
truncate seen;
select t.err('anon', $q$ insert into seen select count(*) from public.search_listings(p_met_in_video => true) $q$);
select t.err('anon', $q$ insert into seen select count(*) from public.search_listings() $q$);
select t.ok((select count(distinct n) from seen) = 1, 'for guests the trust filter changes nothing');
truncate seen;

-- A suspended counterpart does not count.
reset role;
set session_replication_role = replica; -- suspend without the triggers that close her requests
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000a5';
set session_replication_role = origin;
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000a4'), 'a meeting with a suspended account gives no badge');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000000a5';

-- Check-in
select t.as_user('00000000-0000-0000-0000-0000000000a5');
select t.err('authenticated', $q$ insert into seen select count(*) from public.pending_meeting_checkins()
  where other_id = '00000000-0000-0000-0000-0000000000a4' $q$);
select t.ok((select n from seen) = 1, 'after the meeting she is asked whether everything is OK');
truncate seen;
select t.ok(t.err('authenticated', $q$ select public.answer_meeting_checkin((select id from fm), 'ok') $q$) is null, 'she answers');
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 0, 'and is not asked again');
truncate seen;
select t.ok(t.err('authenticated', 'select * from public.meeting_checkins') like '%permission denied%',
  'clients cannot read check-in answers');
select t.as_user('00000000-0000-0000-0000-0000000000a4');
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 1, 'the other woman is still asked: answers are per person');
truncate seen;
select t.as_user('00000000-0000-0000-0000-0000000000a6');
select t.ok(t.err('authenticated', $q$ select public.answer_meeting_checkin((select id from fm), 'ok') $q$) like '%meeting_not_found%',
  'strangers cannot answer for a meeting');

reset role;
update public.meetings set starts_at = now() - interval '15 days', ends_at = now() - interval '15 days' + interval '1 hour'
where id = (select id from fm);
select t.as_user('00000000-0000-0000-0000-0000000000a4');
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 0, 'the question is dropped after 14 days');
truncate seen;
reset role;
update public.meetings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour'
where id = (select id from fm);

-- The other woman blocks her right after the call: the meeting is cancelled, but it took place,
-- so her question stays and she can still answer it. The badge goes for both.
select t.as_user('00000000-0000-0000-0000-0000000000a5');
select t.err('authenticated', $q$ insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), '00000000-0000-0000-0000-0000000000a4') $q$);
reset role;
select t.ok((select status = 'cancelled' and cancelled_at >= starts_at from public.meetings where id = (select id from fm)),
  'a block after the start cancels the meeting and records when');
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000a4') and not public.met_in_video('00000000-0000-0000-0000-0000000000a5'), 'a block between the pair removes the badge');
select t.as_user('00000000-0000-0000-0000-0000000000a4');
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 1, 'blocking her after the call does not silence her question');
truncate seen;

-- "Report" is not stored as an answer: the question goes away once her report exists.
select t.err('authenticated', $q$ insert into public.reports (reporter_id, reported_id, meeting_id, reason)
  values (auth.uid(), '00000000-0000-0000-0000-0000000000a5', (select id from fm), 'harassment') $q$);
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 0, 'once she has reported the meeting, she is not asked again');
truncate seen;

-- A meeting cancelled before its start never took place: no question, no answer.
reset role;
-- (cancelled a day ago, for a slot two hours ago)
update public.meetings set cancelled_at = now() - interval '1 day' where id = (select id from fm);
delete from public.meeting_checkins where meeting_id = (select id from fm);
select t.as_user('00000000-0000-0000-0000-0000000000a5');
select t.err('authenticated', 'insert into seen select count(*) from public.pending_meeting_checkins()');
select t.ok((select n from seen) = 0, 'a meeting cancelled before its start asks nothing');
truncate seen;
select t.ok(t.err('authenticated', $q$ select public.answer_meeting_checkin((select id from fm), 'ok') $q$) like '%meeting_not_found%',
  'and cannot be answered');
reset role;

