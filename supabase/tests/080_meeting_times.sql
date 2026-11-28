-- Bookable starts, overlapping free time and completing past meetings.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- free times, overlaps, completion
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select count(*) from public.bookable_starts(
  (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001')) $q$);
select t.ok((select n from seen) = 0, 'times overlapping a scheduled meeting are not offered');
truncate seen;

select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(t.err('authenticated', $q$
  insert into public.availability_slots (owner_id, starts_at, ends_at)
  values (auth.uid(), date_trunc('day', now()) + interval '2 days 11 hours', date_trunc('day', now()) + interval '2 days 13 hours')
$q$) like '%slot_overlaps%', 'overlapping free-time slots are rejected');
select t.ok(t.err('authenticated', $q$
  insert into public.availability_slots (owner_id, starts_at, ends_at)
  values (auth.uid(), date_trunc('day', now()) + interval '3 days 10 hours', date_trunc('day', now()) + interval '3 days 12 hours')
$q$) is null, 'a separate slot is accepted');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select count(*) from public.bookable_starts(
  (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001')) $q$);
select t.ok((select n from seen) = 3, 'a free 2-hour slot offers three 60-minute starts');
truncate seen;

select t.as_user('00000000-0000-0000-0000-000000000002');
select t.ok(t.err('authenticated', $q$ select * from public.bookable_starts(
  (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'
     and requester_id = '00000000-0000-0000-0000-00000000000b')) $q$) like '%request_not_found%',
  'only the requester can list bookable times');

select t.ok(t.err('authenticated', 'select public.complete_past_meetings()') like '%permission denied%',
  'clients cannot run the completion job');
reset role;
update public.meetings set starts_at = now() - interval '13 hours', ends_at = now() - interval '12 hours', video_room_name = 'bh-room-b1'
where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled';
-- Daily reports both joins (daily-webhook -> record_meeting_join); a stranger or an unknown room is ignored.
select t.ok(public.record_meeting_join('bh-room-b1', '00000000-0000-0000-0000-000000000001', now() - interval '13 hours'), 'the owner joined the call');
select t.ok(not public.record_meeting_join('bh-room-b1', '00000000-0000-0000-0000-000000000002', now()), 'a join by someone who is not a participant is ignored');
select t.ok(not public.record_meeting_join('bh-unknown', '00000000-0000-0000-0000-00000000000b', now()), 'a join to an unknown room is ignored');
select t.ok(not public.request_met((select request_id from public.meetings where video_room_name = 'bh-room-b1')), 'one join is not a meeting');
select t.ok(public.record_meeting_join('bh-room-b1', '00000000-0000-0000-0000-00000000000b', now() - interval '13 hours'), 'the requester joined the call');
select t.ok(public.record_meeting_join('bh-room-b1', '00000000-0000-0000-0000-00000000000b', now()), 'a repeated join event is harmless');
select t.ok(t.err('authenticated', $q$ select public.record_meeting_join('bh-room-b1', auth.uid(), now()) $q$) like '%permission denied%',
  'clients cannot report joins');
select t.ok(public.complete_past_meetings() = 1, 'meetings older than 12 hours are finished');
select t.ok((select status from public.meetings where video_room_name = 'bh-room-b1') = 'completed', 'a meeting both joined is completed');
