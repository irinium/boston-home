-- B24: a block declines the pair's open requests and gives the request credit back once, like a
-- decline, a pause or a listing delete. A pending request is refunded whoever blocks; an accepted
-- one only when the owner blocks and the pair has not met (D13, D14).
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- 5a owns a listing. 5b and 5c have pending requests, 5d an accepted one that never led to a
-- meeting, 5e an accepted one of a pair that met in a call, 5f an accepted one that never led to a
-- meeting either. Each sender bought 5 credits and spent 1.
reset role;
select t.as_user(null);
create temp table b24_settings as select paid_requests_enabled as paid from public.app_settings;
update public.app_settings set paid_requests_enabled = true;
create function t.b24_uid(p text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || p)::uuid $$;
insert into auth.users (id, created_at) select t.b24_uid(n), now() - interval '30 days' from unnest(array['5a','5b','5c','5d','5e','5f']) n;
update public.profiles set verification_status = 'verified', display_name = 'Member ' || right(id::text, 2),
  photo_path = id || '/face.jpg', created_at = now() - interval '30 days'
where id in (select t.b24_uid(n) from unnest(array['5a','5b','5c','5d','5e','5f']) n);
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  select id, 1, true from public.profiles where id in (select t.b24_uid(n) from unnest(array['5a','5b','5c','5d','5e','5f']) n);
insert into public.listing_consents (user_id, policy_version) values (t.b24_uid('5a'), 1);
insert into public.listings (owner_id, status, title, country_code, city) values (t.b24_uid('5a'), 'active', 'Listing 5a', 'PL', 'Gdańsk');
insert into public.credit_ledger (user_id, delta, reason)
  select t.b24_uid(n), 5, 'purchase' from unnest(array['5b','5c','5d','5e','5f']) n;

create function t.b24_request(p_requester text, p_status public.request_status) returns uuid language sql as $$
  with r as (
    insert into public.connection_requests (listing_id, owner_id, requester_id, message, status)
    select id, owner_id, t.b24_uid(p_requester), '', p_status from public.listings where owner_id = t.b24_uid('5a')
    returning id
  ), l as (
    insert into public.credit_ledger (user_id, delta, reason, ref_id) select t.b24_uid(p_requester), -1, 'request_sent', id from r
  ) select id from r;
$$;
create function t.b24_balance(p text) returns bigint language sql as $$
  select coalesce(sum(delta), 0) from public.credit_ledger where user_id = t.b24_uid(p)
$$;
create function t.b24_refunds(p_request uuid) returns bigint language sql as $$
  select count(*) from public.credit_ledger where ref_id = p_request and reason::text like 'refund%'
$$;
create function t.b24_status(p_request uuid) returns public.request_status language sql as $$
  select status from public.connection_requests where id = p_request
$$;

create temp table b24 (who text primary key, req uuid);
insert into b24 values
  ('5b', t.b24_request('5b', 'pending')),
  ('5c', t.b24_request('5c', 'pending')),
  ('5d', t.b24_request('5d', 'accepted')),
  ('5e', t.b24_request('5e', 'accepted')),
  ('5f', t.b24_request('5f', 'accepted'));
create function t.b24_req(p text) returns uuid language sql as $$ select req from b24 where who = p $$;

-- 5e and 5a met in a call through the accepted request.
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, video_room_name)
  values (t.b24_req('5e'), t.b24_uid('5a'), t.b24_uid('5e'), now() - interval '14 hours', now() - interval '13 hours', 'bh-b24-met');
select public.record_meeting_join('bh-b24-met', t.b24_uid('5a'), now() - interval '14 hours');
select public.record_meeting_join('bh-b24-met', t.b24_uid('5e'), now() - interval '14 hours');
select public.finish_past_meetings(t.b24_req('5e'));
select t.ok(public.request_met(t.b24_req('5e')) and not public.request_met(t.b24_req('5d')), 'setup: only 5e met 5a');
select t.ok((select bool_and(t.b24_balance(n) = 4) from unnest(array['5b','5c','5d','5e','5f']) n), 'setup: each sender paid one credit');

-- The owner blocks the sender of a pending request.
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5a'), t.b24_uid('5b'));
select t.ok(t.b24_status(t.b24_req('5b')) = 'declined' and t.b24_refunds(t.b24_req('5b')) = 1 and t.b24_balance('5b') = 5,
  'the owner blocking the sender of a pending request refunds it once');

-- The sender of a pending request blocks the owner.
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5c'), t.b24_uid('5a'));
select t.ok(t.b24_status(t.b24_req('5c')) = 'declined' and t.b24_refunds(t.b24_req('5c')) = 1 and t.b24_balance('5c') = 5,
  'the sender blocking the owner refunds her pending request once');

-- The owner blocks the sender of an accepted request that never led to a meeting.
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5a'), t.b24_uid('5d'));
select t.ok(t.b24_status(t.b24_req('5d')) = 'declined' and t.b24_refunds(t.b24_req('5d')) = 1 and t.b24_balance('5d') = 5,
  'a block refunds an accepted request of a pair that has not met, once');

-- The sender of an accepted request blocks the owner: she cannot withdraw an accepted request,
-- and a block by the payer counts as her own cancel (D14), so the credit is not given back.
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5f'), t.b24_uid('5a'));
select t.ok(t.b24_status(t.b24_req('5f')) = 'declined' and t.b24_refunds(t.b24_req('5f')) = 0 and t.b24_balance('5f') = 4,
  'the sender blocking the owner does not refund her accepted request');
-- Being blocked back by the owner afterwards finds no open request and refunds nothing.
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5a'), t.b24_uid('5f'));
select t.ok(t.b24_refunds(t.b24_req('5f')) = 0 and t.b24_balance('5f') = 4, 'blocking back after her block refunds nothing');

-- A pair that met keeps the request credit spent, as with a pause (D13).
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5e'), t.b24_uid('5a'));
select t.ok(t.b24_status(t.b24_req('5e')) = 'declined' and t.b24_refunds(t.b24_req('5e')) = 0 and t.b24_balance('5e') = 4,
  'a block does not refund an accepted request of a pair that met');

-- Unblocking and blocking again, or blocking back, gives nothing more.
delete from public.blocks where blocker_id = t.b24_uid('5a') and blocked_id = t.b24_uid('5b');
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5a'), t.b24_uid('5b'));
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5b'), t.b24_uid('5a'));
select t.ok(t.b24_refunds(t.b24_req('5b')) = 1 and t.b24_balance('5b') = 5, 'blocking again or back does not refund twice');

-- A request already declined and refunded by the owner is not refunded again by a later block.
insert into b24 values ('5c2', null);
delete from public.blocks where blocker_id = t.b24_uid('5c');
update b24 set req = t.b24_request('5c', 'pending') where who = '5c2';
select t.as_user(t.b24_uid('5a'));
select public.respond_to_request(t.b24_req('5c2'), false);
reset role;
select t.as_user(null);
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5a'), t.b24_uid('5c'));
select t.ok(t.b24_refunds(t.b24_req('5c2')) = 1 and t.b24_balance('5c') = 5, 'a block after a decline does not refund twice');

-- A block still cancels a future paid meeting of the pair and refunds its payer (existing rule).
reset role;
select t.as_user(null);
delete from public.blocks where blocker_id = t.b24_uid('5a') and blocked_id = t.b24_uid('5e');
delete from public.blocks where blocker_id = t.b24_uid('5e');
update b24 set req = t.b24_request('5e', 'accepted') where who = '5e';
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, video_room_name)
  values (t.b24_req('5e'), t.b24_uid('5a'), t.b24_uid('5e'), now() + interval '1 day', now() + interval '1 day 1 hour', 'bh-b24-future');
insert into public.credit_ledger (user_id, delta, reason, ref_id)
  select t.b24_uid('5e'), -1, 'meeting_booked', id from public.meetings where video_room_name = 'bh-b24-future';
select t.ok(t.b24_balance('5e') = 2, 'setup: 5e paid a second request and a future meeting');
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5a'), t.b24_uid('5e'));
select t.ok((select status from public.meetings where video_room_name = 'bh-b24-future') = 'cancelled'
  and t.b24_balance('5e') = 3,
  'a block refunds the future paid meeting of the blocked payer, and not the request of a pair that met');

-- The owner blocks during the pair's first call, both joined: the call counts as met before the
-- block cancels it, so the request credit is not given back.
delete from public.blocks where blocker_id = t.b24_uid('5a') and blocked_id = t.b24_uid('5d');
update b24 set req = t.b24_request('5d', 'accepted') where who = '5d';
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, video_room_name)
  values (t.b24_req('5d'), t.b24_uid('5a'), t.b24_uid('5d'), now() - interval '10 minutes', now() + interval '50 minutes', 'bh-b24-live');
select public.record_meeting_join('bh-b24-live', t.b24_uid('5a'), now() - interval '10 minutes');
select public.record_meeting_join('bh-b24-live', t.b24_uid('5d'), now() - interval '9 minutes');
insert into public.blocks (blocker_id, blocked_id) values (t.b24_uid('5a'), t.b24_uid('5d'));
select t.ok((select status from public.meetings where video_room_name = 'bh-b24-live') = 'cancelled'
  and t.b24_refunds(t.b24_req('5d')) = 0 and t.b24_balance('5d') = 4,
  'a block during a call both joined does not refund the request');

update public.app_settings set paid_requests_enabled = (select paid from b24_settings);
