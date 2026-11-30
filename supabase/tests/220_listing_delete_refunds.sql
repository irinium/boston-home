-- B21: deleting a listing, or the owner's account, ends its requests like a pause (D13) and refunds.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- c4 and c6 own listings; c5 met c4 and has a paid repeat meeting booked; c7 has pending requests to both.
reset role;
select t.as_user(null);
create temp table b21_settings as select paid_requests_enabled as paid from public.app_settings;
update public.app_settings set paid_requests_enabled = true;
insert into auth.users (id, created_at)
select ('00000000-0000-0000-0000-0000000000' || n)::uuid, now() - interval '30 days' from unnest(array['c4','c5','c6','c7']) n;
update public.profiles set verification_status = 'verified', display_name = 'Member ' || right(id::text, 2),
  photo_path = id || '/face.jpg', created_at = now() - interval '30 days'
where right(id::text, 2) in ('c4', 'c5', 'c6', 'c7') and id::text like '00000000-0000-0000-0000-0000000000__';
-- They passed the sign-up gate and gave the art. 9 consent (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where right(id::text, 2) in ('c4', 'c5', 'c6', 'c7') and id::text like '00000000-0000-0000-0000-0000000000__';
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where right(id::text, 2) in ('c4', 'c5', 'c6', 'c7') and id::text like '00000000-0000-0000-0000-0000000000__';
insert into public.listings (owner_id, status, title, country_code, city)
select ('00000000-0000-0000-0000-0000000000' || o)::uuid, 'active', 'Listing ' || o, 'PL', 'Kraków' from unnest(array['c4','c6']) o;
create function t.b21_uid(p text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || p)::uuid $$;
create function t.b21_send(p_owner text, p_requester text, p_status public.request_status) returns uuid language sql as $$
  with r as (
    insert into public.connection_requests (listing_id, owner_id, requester_id, message, status)
    select id, owner_id, t.b21_uid(p_requester), '', p_status from public.listings where owner_id = t.b21_uid(p_owner)
    returning id
  ), l as (
    insert into public.credit_ledger (user_id, delta, reason, ref_id) select t.b21_uid(p_requester), -1, 'request_sent', id from r
  ) select id from r;
$$;
create function t.b21_balance(p text) returns bigint language sql as $$
  select coalesce(sum(delta), 0) from public.credit_ledger where user_id = t.b21_uid(p)
$$;
create function t.b21_meeting(p_request uuid, p_room text, p_starts timestamptz) returns uuid language sql as $$
  insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, video_room_name)
  select id, owner_id, requester_id, p_starts, p_starts + interval '1 hour', p_room from public.connection_requests where id = p_request
  returning id;
$$;
insert into public.credit_ledger (user_id, delta, reason) select t.b21_uid(n), 5, 'purchase' from unnest(array['c5','c7']) n;

create temp table b21 as select t.b21_send('c4', 'c5', 'accepted') as met_req, t.b21_send('c4', 'c7', 'pending') as pending_req;
-- c4 and c5 met in a call, then c5 booked a paid repeat meeting for tomorrow.
select t.b21_meeting((select met_req from b21), 'bh-b21-met', now() - interval '14 hours');
select public.record_meeting_join('bh-b21-met', t.b21_uid('c4'), now() - interval '14 hours');
select public.record_meeting_join('bh-b21-met', t.b21_uid('c5'), now() - interval '14 hours');
select public.finish_past_meetings((select met_req from b21));
insert into public.credit_ledger (user_id, delta, reason, ref_id)
select t.b21_uid('c5'), -1, 'meeting_booked', t.b21_meeting((select met_req from b21), 'bh-b21-paid', now() + interval '1 day');
select t.ok(t.b21_balance('c5') = 3 and t.b21_balance('c7') = 4, 'setup: c5 paid a request and a meeting, c7 a request');

-- The owner deletes her listing.
select t.as_user(t.b21_uid('c4'));
select t.ok(t.err('authenticated', 'delete from public.listings where owner_id = auth.uid()') is null, 'the owner can delete her listing');
reset role;
select t.ok(not exists (select 1 from public.listings where owner_id = t.b21_uid('c4')), 'the listing and its requests are gone');
select t.ok(exists (select 1 from public.credit_ledger where user_id = t.b21_uid('c5') and reason = 'refund_meeting_cancelled'),
  'the paid meeting she booked is refunded');
select t.ok(t.b21_balance('c5') = 4, 'a pair that met does not get the request credit back (as on pause)');
select t.ok(exists (select 1 from public.credit_ledger where user_id = t.b21_uid('c7') and reason = 'refund_declined'
  and ref_id = (select pending_req from b21)), 'a pending request gets its credit back');
select t.ok(t.b21_balance('c7') = 5, 'c7 is back to her full balance');

-- The other owner deletes her account (delete-account removes the auth user).
-- c7 has a pending request to her; c5 met her and booked a paid repeat meeting for tomorrow.
select t.b21_send('c6', 'c7', 'pending');
create temp table b21_c6 as select t.b21_send('c6', 'c5', 'accepted') as met_req;
select t.b21_meeting((select met_req from b21_c6), 'bh-b21-c6-met', now() - interval '14 hours');
select public.record_meeting_join('bh-b21-c6-met', t.b21_uid('c6'), now() - interval '14 hours');
select public.record_meeting_join('bh-b21-c6-met', t.b21_uid('c5'), now() - interval '14 hours');
select public.finish_past_meetings((select met_req from b21_c6));
insert into public.credit_ledger (user_id, delta, reason, ref_id)
select t.b21_uid('c5'), -1, 'meeting_booked', t.b21_meeting((select met_req from b21_c6), 'bh-b21-c6-paid', now() + interval '1 day');
select t.ok(t.b21_balance('c7') = 4 and t.b21_balance('c5') = 2, 'setup: c7 paid a request to c6, c5 a request and a meeting');
select t.as_user(null);
select t.ok(t.err('postgres', format('delete from auth.users where id = %L', t.b21_uid('c6'))) is null,
  'an owner with an open request and a scheduled meeting can delete her account');
select t.ok(not exists (select 1 from public.profiles where id = t.b21_uid('c6')), 'her profile is gone');
select t.ok(t.b21_balance('c7') = 5, 'the sender gets the request credit back when the owner deletes her account');
select t.ok((select count(*) from public.credit_ledger where user_id = t.b21_uid('c5') and reason = 'refund_meeting_cancelled') = 2
  and t.b21_balance('c5') = 3, 'the payer of the paid meeting is refunded once (one refund per deleted listing)');
select t.ok(not exists (select 1 from public.notification_outbox where user_id = t.b21_uid('c6')), 'nothing is queued for the deleted owner');

update public.app_settings set paid_requests_enabled = (select paid from b21_settings);
