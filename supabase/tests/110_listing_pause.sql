-- Pausing a listing ends its requests.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- Pausing a listing ends its requests: declined, senders refunded, meetings cancelled.
reset role;
-- The sender is an active member: since T9 no request can be written for a suspended account.
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  select l.id, l.owner_id, '00000000-0000-0000-0000-000000000002', ''
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-00000000000a';
create temp table pause_req as
  select r.id, r.requester_id from public.connection_requests r
  join public.listings l on l.id = r.listing_id
  where l.status = 'active' and r.status in ('pending', 'accepted') and r.requester_id <> '00000000-0000-0000-0000-00000000000b'
  limit 1;
select t.ok((select count(*) from pause_req) = 1, 'a listing with an open request to pause');
insert into public.credit_ledger (user_id, delta, reason, ref_id)
  select requester_id, -1, 'request_sent', id from pause_req;
create temp table pause_bal as select public.credit_balance((select requester_id from pause_req)) as before;
update public.listings set status = 'paused'
  where id = (select listing_id from public.connection_requests where id = (select id from pause_req));
select t.ok((select status from public.connection_requests where id = (select id from pause_req)) = 'declined',
  'pausing a listing declines its open requests');
select t.ok(public.credit_balance((select requester_id from pause_req)) = (select before from pause_bal) + 1,
  'and refunds the senders');
update public.listings set status = 'active'
  where id = (select listing_id from public.connection_requests where id = (select id from pause_req));
