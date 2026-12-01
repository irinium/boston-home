-- Repeat meetings cost a credit; cancelling refunds it once.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- After the pair has met, each further meeting costs the booker a credit (when credits are on).
update public.app_settings set paid_requests_enabled = true;
delete from public.credit_ledger where user_id = '00000000-0000-0000-0000-00000000000b';
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select public.meeting_price((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b')) $q$);
select t.ok((select n from seen) = 1, 'the price shows 1 credit once the pair has met');
truncate seen;
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours', 1)
$q$) like '%insufficient_credits%', 'after a meeting took place, another one needs a credit');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours', p_minutes => 15)
$q$) is not null, 'the client cannot choose the length of the reserved window');
-- T63: the booking charges only the price she confirmed; a stale price is refused.
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours', 0)
$q$) like '%price_changed%', 'a booking confirmed as free is refused once the meeting costs a credit');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours')
$q$) like '%price_changed%', 'a booking without a confirmed price books only a free meeting');
reset role;
update public.app_settings set paid_requests_enabled = false;
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours', 1)
$q$) like '%price_changed%', 'a booking confirmed at 1 credit is refused when the meeting became free');
reset role;
select t.ok(not exists (select 1 from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled')
  and not exists (select 1 from public.credit_ledger where user_id = '00000000-0000-0000-0000-00000000000b' and reason = 'meeting_booked'),
  'a refused price books nothing and charges nothing');
update public.app_settings set paid_requests_enabled = true;
select t.as_user('00000000-0000-0000-0000-00000000000b');
reset role;
insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-00000000000b', 1, 'purchase');
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours', 1)
$q$) is null, 'with a credit the pair can meet again');
reset role;
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 0, 'the second meeting spent the credit');
select t.ok((select ends_at - starts_at from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled') = interval '60 minutes',
  'the database reserves 60 minutes');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$ select public.cancel_meeting((select id from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled')) $q$) is null, 'a meeting can be cancelled before the start');
reset role;
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 1, 'cancelling a paid meeting before the start refunds it');
update public.meetings set status = 'scheduled' where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'cancelled' and starts_at > now();
update public.meetings set status = 'cancelled' where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled';
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 1, 'the refund happens only once');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours', 1)
$q$) is null, 'the refunded credit books the next meeting');
reset role;
update public.meetings set starts_at = now() - interval '1 hour', ends_at = now(), video_room_name = 'bh-room-b2' where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled';
select public.record_meeting_join('bh-room-b2', '00000000-0000-0000-0000-000000000001', now() - interval '1 hour');
select public.record_meeting_join('bh-room-b2', '00000000-0000-0000-0000-00000000000b', now() - interval '1 hour');
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$ select public.cancel_meeting((select id from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled')) $q$) like '%meeting_started%',
  'a call both joined cannot be cancelled, so it counts as met');
