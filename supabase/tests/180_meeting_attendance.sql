-- Meeting attendance (D1, D13, D14): met only when both joined, missed and late-payer refunds, pausing after meeting.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- Owner 2 and requester 3 have an accepted request; each paid meeting below is set up directly.
reset role;
-- Earlier files leave blocks between owner 2 and requester 3; set them aside, since the
-- T9 interaction guard refuses requests and meetings for a blocked pair, and for the block cases.
create temp table att_saved_blocks as select * from public.blocks
  where (blocker_id, blocked_id) in (('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003'),
                                     ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002'));
delete from public.blocks b using att_saved_blocks s where b.blocker_id = s.blocker_id and b.blocked_id = s.blocked_id;

update public.app_settings set paid_requests_enabled = true;
create temp table att_req as
  with r as (
    insert into public.connection_requests (listing_id, owner_id, requester_id, status)
    select id, owner_id, '00000000-0000-0000-0000-000000000003', 'accepted' from public.listings
    where owner_id = '00000000-0000-0000-0000-000000000002'
    returning id
  ) select id from r;
insert into public.credit_ledger (user_id, delta, reason, ref_id)
  select '00000000-0000-0000-0000-000000000003', -1, 'request_sent', id from att_req;
create function t.paid_meeting(p_room text, p_starts timestamptz) returns uuid language sql as $$
  with m as (
    insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, video_room_name)
    select id, '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', p_starts, p_starts + interval '1 hour', p_room
    from att_req returning id
  ), l as (
    insert into public.credit_ledger (user_id, delta, reason, ref_id)
    select '00000000-0000-0000-0000-000000000003', -1, 'meeting_booked', id from m
  ) select id from m;
$$;
create function t.refunds(p_room text) returns bigint language sql as $$
  select count(*) from public.credit_ledger l join public.meetings m on m.id = l.ref_id
  where m.video_room_name = p_room and l.reason in ('refund_meeting_cancelled', 'refund_meeting_missed');
$$;

-- The owner does not come: the meeting is missed and the payer gets her credit back.
select t.paid_meeting('bh-att-1', now() - interval '13 hours');
select public.record_meeting_join('bh-att-1', '00000000-0000-0000-0000-000000000003', now() - interval '13 hours');
select public.finish_past_meetings(null);
select t.ok((select status from public.meetings where video_room_name = 'bh-att-1') = 'missed', 'a meeting only one woman joined is missed');
select t.ok(t.refunds('bh-att-1') = 1, 'the payer is refunded when the other woman does not come');
select t.ok(not public.request_met((select id from att_req)), 'a missed meeting does not count as met');
update public.meetings set status = 'scheduled' where video_room_name = 'bh-att-1';
update public.meetings set status = 'missed' where video_room_name = 'bh-att-1';
select t.ok(t.refunds('bh-att-1') = 1, 'a missed meeting is refunded only once');

-- The payer does not come while the owner does: no refund.
select t.paid_meeting('bh-att-2', now() - interval '13 hours');
select public.record_meeting_join('bh-att-2', '00000000-0000-0000-0000-000000000002', now() - interval '13 hours');
select public.finish_past_meetings(null);
select t.ok((select status from public.meetings where video_room_name = 'bh-att-2') = 'missed'
  and t.refunds('bh-att-2') = 0, 'a payer who did not come herself is not refunded');

-- Nobody comes: the payer is refunded.
select t.paid_meeting('bh-att-3', now() - interval '13 hours');
select public.finish_past_meetings(null);
select t.ok(t.refunds('bh-att-3') = 1, 'a meeting nobody joined is refunded');

-- After the start the other woman has not come: the payer may cancel and is refunded.
select t.paid_meeting('bh-att-4', now() - interval '20 minutes');
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.ok(t.err('authenticated', format('select public.cancel_meeting(%L)', (select id from public.meetings where video_room_name = 'bh-att-4'))) is null,
  'a started meeting the other woman did not join can be cancelled');
reset role;
select t.ok(t.refunds('bh-att-4') = 1, 'and the payer gets her credit back');

-- The owner joined, the payer is late, and the owner cancels: the payer is refunded.
select t.paid_meeting('bh-att-5', now() - interval '1 minute');
select public.record_meeting_join('bh-att-5', '00000000-0000-0000-0000-000000000002', now() - interval '2 minutes');
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.ok(t.err('authenticated', format('select public.cancel_meeting(%L)', (select id from public.meetings where video_room_name = 'bh-att-5'))) is null,
  'the woman who came can cancel a meeting the other did not join yet');
reset role;
select t.ok(t.refunds('bh-att-5') = 1, 'a late payer is refunded when the other woman cancels');

-- The owner joined and the late payer cancels herself: no refund.
select t.paid_meeting('bh-att-5b', now() - interval '1 minute');
select public.record_meeting_join('bh-att-5b', '00000000-0000-0000-0000-000000000002', now() - interval '2 minutes');
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.ok(t.err('authenticated', format('select public.cancel_meeting(%L)', (select id from public.meetings where video_room_name = 'bh-att-5b'))) is null,
  'the late payer can cancel');
reset role;
select t.ok(t.refunds('bh-att-5b') = 0, 'a payer who cancels after the other woman came and she did not is not refunded');

-- The owner joined, then blocks the late payer: the payer is refunded (as on main).
select t.paid_meeting('bh-att-5c', now() - interval '1 minute');
select public.record_meeting_join('bh-att-5c', '00000000-0000-0000-0000-000000000002', now() - interval '2 minutes');
update public.meetings set status = 'cancelled' where video_room_name = 'bh-att-5c';
select t.ok(t.refunds('bh-att-5c') = 1, 'a meeting ended by a block or a suspension after the other woman joined refunds the late payer');

-- The owner joined, then the late payer blocks her: no refund (a block by the payer counts as her cancel).
select t.paid_meeting('bh-att-5d', now() - interval '1 minute');
select public.record_meeting_join('bh-att-5d', '00000000-0000-0000-0000-000000000002', now() - interval '2 minutes');
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002');
select t.ok((select status from public.meetings where video_room_name = 'bh-att-5d') = 'cancelled'
  and t.refunds('bh-att-5d') = 0, 'a late payer who blocks the woman who came is not refunded');
delete from public.blocks where blocker_id = '00000000-0000-0000-0000-000000000003' and blocked_id = '00000000-0000-0000-0000-000000000002';
update public.connection_requests set status = 'accepted', responded_at = null where id = (select id from att_req);

-- The owner joined, then blocks the late payer: the payer is refunded.
select t.paid_meeting('bh-att-5e', now() - interval '1 minute');
select public.record_meeting_join('bh-att-5e', '00000000-0000-0000-0000-000000000002', now() - interval '2 minutes');
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003');
select t.ok(t.refunds('bh-att-5e') = 1, 'the woman who came blocking the late payer refunds her');
delete from public.blocks where blocker_id = '00000000-0000-0000-0000-000000000002' and blocked_id = '00000000-0000-0000-0000-000000000003';
update public.connection_requests set status = 'accepted', responded_at = null where id = (select id from att_req);

-- Both joined: the pair has met and the next meeting costs a credit.
select t.paid_meeting('bh-att-6', now() - interval '13 hours');
select public.record_meeting_join('bh-att-6', '00000000-0000-0000-0000-000000000002', now() - interval '13 hours');
select public.record_meeting_join('bh-att-6', '00000000-0000-0000-0000-000000000003', now() - interval '13 hours');
select public.finish_past_meetings(null);
select t.ok((select status from public.meetings where video_room_name = 'bh-att-6') = 'completed' and t.refunds('bh-att-6') = 0,
  'a meeting both joined is completed and not refunded');
select t.ok(public.meeting_cost((select id from att_req)) = 1, 'after meeting in a call the next booking costs a credit');

-- Pausing the listing of a pair that has met (D13): a future meeting is cancelled and refunded,
-- the request is declined, but the request credit is not given back.
-- The owner's block above already gave this reused request's credit back once (B24), so the check
-- is that the pause adds no refund of its own.
select t.paid_meeting('bh-att-7', now() - interval '1 minute');
select public.record_meeting_join('bh-att-7', '00000000-0000-0000-0000-000000000002', now() - interval '2 minutes');
create temp table att_declined_before as
  select count(*) as n from public.credit_ledger where ref_id = (select id from att_req) and reason = 'refund_declined';
update public.listings set status = 'paused' where owner_id = '00000000-0000-0000-0000-000000000002';
select t.ok((select status from public.meetings where video_room_name = 'bh-att-7') = 'cancelled' and t.refunds('bh-att-7') = 1,
  'pausing cancels and refunds a meeting the late payer had not joined yet');
select t.ok((select status from public.connection_requests where id = (select id from att_req)) = 'declined', 'pausing declines the request');
select t.ok((select count(*) from public.credit_ledger where ref_id = (select id from att_req) and reason = 'refund_declined')
  = (select n from att_declined_before), 'pausing does not refund the request credit of a pair that has met');
update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-000000000002';
update public.app_settings set paid_requests_enabled = false;

-- Put the set-aside blocks back without running the block trigger again.
set session_replication_role = replica;
insert into public.blocks select * from att_saved_blocks;
set session_replication_role = origin;
