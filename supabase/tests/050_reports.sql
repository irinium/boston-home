-- Reports and automatic suspension; clients cannot run server jobs.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- report: "this is a man"
select t.as_user('00000000-0000-0000-0000-00000000000d');
select t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000002'), 'Hi')
$q$);
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.ok(t.err('authenticated', $q$
  insert into public.reports (reporter_id, reported_id, reason, details)
  values (auth.uid(), '00000000-0000-0000-0000-00000000000d', 'is_man', 'Чоловік на відеодзвінку')
$q$) is null, 'woman reports a man');
select t.ok((select is_suspended from public.profiles where id = '00000000-0000-0000-0000-00000000000d'),
  'a report from someone who interacted suspends the account at once');
select t.ok((select status = 'declined' from public.connection_requests
  where requester_id = '00000000-0000-0000-0000-00000000000d' and owner_id = '00000000-0000-0000-0000-000000000002'),
  'reporting blocks and closes open requests');
select t.ok((select snapshot ->> 'display_name' = 'User d' from public.reports limit 1), 'report keeps a snapshot');

select t.as_user('00000000-0000-0000-0000-00000000000d');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000003'), 'Hi')
$q$) like '%verification_required%', 'suspended accounts cannot send requests');
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings() where photo_paths is not null $q$);
select t.ok((select n from seen) = 0, 'suspended accounts lose access to photos');
truncate seen;

-- A single stranger's report does not suspend an honest woman.
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.err('authenticated', $q$
  insert into public.reports (reporter_id, reported_id, reason) values (auth.uid(), '00000000-0000-0000-0000-00000000000a', 'is_man')
$q$);
select t.ok(not (select is_suspended from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  'one report from a stranger does not suspend');

select t.ok(t.err('authenticated', 'select public.expire_stale_requests()') like '%permission denied%',
  'clients cannot run the expiry job');
select t.ok(t.err('authenticated', $q$ select public.credit_balance('00000000-0000-0000-0000-00000000000a') $q$) like '%permission denied%',
  'clients cannot read other users'' balances');
reset role;
select t.ok(public.expire_stale_requests() = 0, 'expiry job runs');
