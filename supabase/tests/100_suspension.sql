-- A suspension ends meetings and requests.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- A suspension (through the trigger) ends everything: meetings, requests; the other woman is refunded.
reset role;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-000000000001';
select t.ok((select count(*) from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled') = 0,
  'suspending the owner cancels the meeting');
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 1, 'and refunds the requester even after the start');
select t.ok((select status from public.connection_requests where id = (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b')) = 'declined', 'and declines requests to her listing');
select t.ok(not public.can_meet('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'), 'a suspended account cannot meet');
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '4 days 10 hours')
$q$) is not null, 'nobody can book with a suspended owner');
reset role;
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-000000000001';
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-00000000000b';
select t.ok(not public.can_meet('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'), 'a suspended requester cannot meet either');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-00000000000b';
update public.app_settings set paid_requests_enabled = false;

-- Test fixture: reopen the request so later sections have a scheduled meeting to work with.
update public.connection_requests set status = 'accepted' where id = (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b');
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours')
$q$) is null, 'after the suspension is lifted and the request reopened, the pair can book again');
reset role;
