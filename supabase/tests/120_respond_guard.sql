-- Accepting needs both women able to meet (B11).
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- Accepting needs both women able to meet. Triggers are bypassed only to build the case
-- (a pending request from a suspended sender), which the suspension trigger would otherwise close
-- and the T9 interaction guard would refuse to write.
set session_replication_role = replica;
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  select l.id, l.owner_id, '00000000-0000-0000-0000-00000000000d', ''
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-00000000000a'
  on conflict do nothing;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-00000000000d';
set session_replication_role = origin;
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(t.err('authenticated', $q$ select public.respond_to_request(
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-00000000000d' and status = 'pending' limit 1), true) $q$)
  like '%cannot_meet%', 'a request from a suspended account cannot be accepted');
select t.ok(t.err('authenticated', $q$ select public.respond_to_request(
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-00000000000d' and status = 'pending' limit 1), false) $q$)
  is null, 'but it can be declined');
reset role;
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-00000000000d';
