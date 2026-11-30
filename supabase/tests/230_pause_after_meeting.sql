-- B22: a pause gives no credits back once the pair has met (D13), also through a new request after
-- a republish, and pause plus republish does not make the next meeting free.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- 98 owns a listing; 99 met her through an accepted request and they are in a paid repeat call both joined.
reset role;
select t.as_user(null);
create temp table b22_settings as select paid_requests_enabled as paid from public.app_settings;
update public.app_settings set paid_requests_enabled = true;
create function t.b22_uid(p text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || p)::uuid $$;
insert into auth.users (id, created_at) select t.b22_uid(n), now() - interval '30 days' from unnest(array['98','99']) n;
update public.profiles set verification_status = 'verified', display_name = 'Member ' || right(id::text, 2),
  photo_path = id || '/face.jpg', created_at = now() - interval '30 days'
where id in (t.b22_uid('98'), t.b22_uid('99'));
-- They passed the sign-up gate and gave the art. 9 consent (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed) select id, 1, true from public.profiles where id in (t.b22_uid('98'), t.b22_uid('99'));
insert into public.listing_consents (user_id, policy_version) select id, 1 from public.profiles where id in (t.b22_uid('98'), t.b22_uid('99'));
insert into public.listings (owner_id, status, title, country_code, city) values (t.b22_uid('98'), 'active', 'Listing 98', 'PL', 'Kraków');
insert into public.credit_ledger (user_id, delta, reason) values (t.b22_uid('99'), 5, 'purchase');

create function t.b22_request(p_status public.request_status default 'accepted') returns uuid language sql as $$
  with r as (
    insert into public.connection_requests (listing_id, owner_id, requester_id, message, status)
    select id, owner_id, t.b22_uid('99'), '', p_status from public.listings where owner_id = t.b22_uid('98')
    returning id
  ), l as (
    insert into public.credit_ledger (user_id, delta, reason, ref_id) select t.b22_uid('99'), -1, 'request_sent', id from r
  ) select id from r;
$$;
create function t.b22_meeting(p_request uuid, p_room text, p_starts timestamptz, p_paid boolean) returns uuid language sql as $$
  with m as (
    insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, video_room_name)
    select id, owner_id, requester_id, p_starts, p_starts + interval '1 hour', p_room from public.connection_requests where id = p_request
    returning id
  ), l as (
    insert into public.credit_ledger (user_id, delta, reason, ref_id) select t.b22_uid('99'), -1, 'meeting_booked', id from m where p_paid
  ) select id from m;
$$;
create function t.b22_balance() returns bigint language sql as $$
  select coalesce(sum(delta), 0) from public.credit_ledger where user_id = t.b22_uid('99')
$$;
create function t.b22_refunds() returns bigint language sql as $$
  select count(*) from public.credit_ledger where user_id = t.b22_uid('99') and reason::text like 'refund%'
$$;

create temp table b22 as select t.b22_request() as first_req;
select t.b22_meeting((select first_req from b22), 'bh-b22-met', now() - interval '14 hours', false);
select public.record_meeting_join('bh-b22-met', t.b22_uid('98'), now() - interval '14 hours');
select public.record_meeting_join('bh-b22-met', t.b22_uid('99'), now() - interval '14 hours');
select public.finish_past_meetings((select first_req from b22));
select t.b22_meeting((select first_req from b22), 'bh-b22-live', now() - interval '30 minutes', true);
select public.record_meeting_join('bh-b22-live', t.b22_uid('98'), now() - interval '30 minutes');
select public.record_meeting_join('bh-b22-live', t.b22_uid('99'), now() - interval '29 minutes');
select t.ok(t.b22_balance() = 3, 'setup: 99 paid a request and a repeat call');

-- The owner pauses: no credit comes back and the call both joined goes on.
update public.listings set status = 'paused' where owner_id = t.b22_uid('98');
select t.ok(t.b22_refunds() = 0 and t.b22_balance() = 3, 'a pause refunds neither the request nor the call of a pair that met');
select t.ok((select status from public.meetings where video_room_name = 'bh-b22-live') = 'scheduled', 'a call both joined is not cancelled');

-- She republishes and 99 sends a new request: the pair has met, so the next meeting costs a credit.
update public.listings set status = 'active' where owner_id = t.b22_uid('98');
insert into b22 select t.b22_request();
select t.ok(public.meeting_cost((select first_req from b22 offset 1)) = 1, 'after pause and republish the next meeting still costs 1');
select t.ok(public.request_met((select first_req from b22 offset 1)), 'a new request of a pair that met counts as met');

-- A future paid meeting is still cancelled and refunded by a pause; the request credit is not.
select t.b22_meeting((select first_req from b22 offset 1), 'bh-b22-future', now() + interval '1 day', true);
select t.ok(t.b22_balance() = 1, 'setup: 99 paid the second request and a future meeting');
update public.listings set status = 'paused' where owner_id = t.b22_uid('98');
select t.ok((select status from public.meetings where video_room_name = 'bh-b22-future') = 'cancelled'
  and exists (select 1 from public.credit_ledger l join public.meetings m on m.id = l.ref_id
              where m.video_room_name = 'bh-b22-future' and l.reason = 'refund_meeting_cancelled'),
  'a future paid meeting is cancelled and refunded');
select t.ok(t.b22_balance() = 2, 'but the request credit of a pair that met does not come back');

-- A new request of the pair that is still pending was never accepted: a pause and a delete each
-- give its credit back exactly once, even though the pair met before.
create function t.b22_refunded(p_request uuid) returns bigint language sql as $$
  select count(*) from public.credit_ledger where ref_id = p_request and reason = 'refund_declined'
$$;
update public.listings set status = 'active' where owner_id = t.b22_uid('98');
insert into b22 select t.b22_request('pending');
select t.ok(t.b22_balance() = 1, 'setup: 99 paid a third, pending request');
update public.listings set status = 'paused' where owner_id = t.b22_uid('98');
update public.listings set status = 'active' where owner_id = t.b22_uid('98');
update public.listings set status = 'paused' where owner_id = t.b22_uid('98');
select t.ok(t.b22_refunded((select first_req from b22 offset 2)) = 1 and t.b22_balance() = 2,
  'a pause refunds a pending request of a pair that met, once');
update public.listings set status = 'active' where owner_id = t.b22_uid('98');
insert into b22 select t.b22_request('pending');
select t.ok(t.b22_balance() = 1, 'setup: 99 paid a fourth, pending request');
delete from public.listings where owner_id = t.b22_uid('98');
select t.ok(t.b22_balance() = 2 and (select count(*) from public.credit_ledger
  where user_id = t.b22_uid('99') and reason = 'refund_declined') = 2,
  'deleting the listing refunds a pending request of a pair that met, once');

update public.app_settings set paid_requests_enabled = (select paid from b22_settings);
