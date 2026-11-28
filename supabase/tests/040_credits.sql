-- Paid requests and refunds.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- paid requests and refunds
reset role;
update public.app_settings set paid_requests_enabled = true;
insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-00000000000d', 2, 'purchase');

select t.as_user('00000000-0000-0000-0000-00000000000d');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'), 'Hello')
$q$) is null, 'paid request spends a credit');
select t.err('authenticated', 'insert into seen select public.my_credit_balance()');
select t.ok((select n from seen) = 1, 'balance after spending is 1');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.connection_requests $q$);
select t.ok((select n from seen) = 1, 'a user sees only her own requests');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000b' $q$);
select t.ok((select n from seen) = 0, 'strangers cannot read each other''s profiles');
truncate seen;

select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests
    where requester_id = '00000000-0000-0000-0000-00000000000d'), false)
$q$) is null, 'owner declines');
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000d') = 2, 'declined request refunds the credit');
