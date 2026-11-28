-- Accepting a request, adding free time and booking a meeting.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- owner 1 accepts, sets availability, bella books
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.err('authenticated', $q$ insert into seen select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000b' $q$);
select t.ok((select n from seen) = 1, 'owner sees the profile of whoever sent her a request');
truncate seen;
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests where owner_id = auth.uid()), true)
$q$) is null, 'owner accepts');
select t.ok(t.err('authenticated', $q$
  insert into public.availability_slots (owner_id, starts_at, ends_at)
  values (auth.uid(), date_trunc('day', now()) + interval '2 days 10 hours', date_trunc('day', now()) + interval '2 days 12 hours')
$q$) is null, 'owner adds availability');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'),
    date_trunc('day', now()) + interval '2 days 13 hours')
$q$) like '%slot_unavailable%', 'cannot book outside availability');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'),
    date_trunc('day', now()) + interval '2 days 10 hours 30 minutes')
$q$) is null, 'books a meeting inside availability');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'),
    date_trunc('day', now()) + interval '2 days 11 hours')
$q$) like '%meeting_exists%', 'one scheduled meeting per request');
select t.ok(t.err('authenticated', 'select video_room_name from public.meetings') like '%permission denied%',
  'video room names are not readable by clients');
