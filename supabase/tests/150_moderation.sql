-- The moderation admin panel.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- moderation admin panel
reset role;
select set_config('request.jwt.claims', '', false);
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000e'),  -- erin: moderator (staff account)
  ('00000000-0000-0000-0000-00000000000f');  -- fran: second moderator
insert into public.admin_users (user_id) values
  ('00000000-0000-0000-0000-00000000000e'), ('00000000-0000-0000-0000-00000000000f');
select t.ok(t.err('postgres', $q$ insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-000000000001') $q$)
  like '%staff_account_required%', 'a member account (with a profile and listing) cannot be made an admin');
select t.ok(t.err('postgres', $q$ update public.profiles set display_name = 'Erin' where id = '00000000-0000-0000-0000-00000000000e' $q$)
  like '%staff_account_cannot_be_member%', 'an admin account cannot fill in a member profile');
select t.ok(t.err('postgres', $q$ insert into public.listings (owner_id, title, country_code, city)
  values ('00000000-0000-0000-0000-00000000000e', 'Staff listing', 'PL', 'Warszawa') $q$)
  like '%staff_account_cannot_be_member%', 'an admin account cannot publish a listing');

insert into public.reports (reporter_id, reported_id, reason, details)
  values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'fake', 'stock photos');
create temp table mr as select id from public.reports where reported_id = '00000000-0000-0000-0000-000000000003';
create temp table ml as select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000003';
grant select on mr, ml to authenticated;

select t.as_user(null);
select t.ok(t.err('anon', $q$ select public.admin_whoami() $q$) like '%permission denied%',
  'guests cannot call admin RPCs');

select t.as_user('00000000-0000-0000-0000-00000000000a');
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
select t.ok(t.err('authenticated', $q$ select * from public.admin_users $q$) like '%permission denied%',
  'clients cannot read the admin list');
select t.ok(t.err('authenticated', $q$ insert into public.admin_users (user_id) values (auth.uid()) $q$) like '%permission denied%',
  'clients cannot make themselves admins');
select t.ok(t.err('authenticated', $q$ select * from public.moderation_log $q$) like '%permission denied%',
  'clients cannot read the moderation log directly');
select t.ok(t.err('authenticated', $q$ select public.is_admin(auth.uid()) $q$) like '%permission denied%',
  'clients cannot call the internal admin check');
select t.ok(t.err('authenticated', $q$ select public.write_moderation_log(auth.uid(), 'suspend_account', 'forged') $q$)
  like '%permission denied%', 'clients cannot write log rows');
set role authenticated;
select t.ok(not (public.admin_whoami() ->> 'is_admin')::boolean, 'a member is told she is not an admin');
reset role;
select t.ok(t.err('authenticated', $q$ select * from public.admin_report_queue() $q$) like '%not_admin%',
  'members cannot read the report queue');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000000003', 'because') $q$)
  like '%not_admin%', 'members cannot suspend accounts');
select t.ok(t.err('authenticated', $q$ select public.admin_hide_listing((select id from ml), 'because') $q$)
  like '%not_admin%', 'members cannot hide listings');
select t.ok(t.err('authenticated', $q$ select * from public.admin_moderation_log() $q$) like '%not_admin%',
  'members cannot read the audit log');

-- erin without a second factor
select t.as_user('00000000-0000-0000-0000-00000000000e');
select set_config('request.jwt.claims', '{"aal": "aal1"}', false);
set role authenticated;
select t.ok((public.admin_whoami() ->> 'is_admin')::boolean and not (public.admin_whoami() ->> 'mfa_verified')::boolean,
  'an admin without MFA is told to pass the second factor');
reset role;
select t.ok(t.err('authenticated', $q$ select * from public.admin_report_queue() $q$) like '%not_admin%',
  'an aal1 session cannot read the queue');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000000003', 'because') $q$)
  like '%not_admin%', 'an aal1 session cannot act');

select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
set role authenticated;
select t.ok((public.admin_whoami() ->> 'is_admin')::boolean and (public.admin_whoami() ->> 'mfa_verified')::boolean,
  'an admin with MFA is recognised');
select t.ok(exists (select 1 from public.admin_report_queue() q where q.id = (select id from mr)
  and q.reported_display_name = 'User 3' and q.open_reports_against = 1 and q.listing_id = (select id from ml)
  and not q.is_serious and q.priority = 1),
  'the queue shows the open report with the reported account and her listing');
select t.ok(not exists (select 1 from public.admin_report_queue(array['resolved']::public.report_status[])),
  'the queue filters by status');
select t.ok((select count(*) from public.admin_report_queue(p_limit := 1)) = 1, 'the queue honours the page size');
select t.ok((public.admin_account('00000000-0000-0000-0000-000000000003') ->> 'open_reports')::int = 1
  and not (public.admin_account('00000000-0000-0000-0000-000000000003') ?| array['approx_lat', 'approx_lng', 'city', 'photo_path']),
  'the account summary shows reports but no location or photo');
select t.ok((public.admin_account('00000000-0000-0000-0000-00000000000e') ->> 'is_self')::boolean
  and not (public.admin_account('00000000-0000-0000-0000-000000000003') ->> 'is_self')::boolean,
  'the account summary says when it is her own');
reset role;
select t.ok(pg_get_function_result('public.admin_report_queue(public.report_status[], integer, timestamptz, uuid, integer)'::regprocedure)
  not like '%reporter%', 'the queue never returns who filed a report');

-- triage order and exact cursors (B13): 3 reports in one transaction share created_at to the microsecond
insert into public.reports (reporter_id, reported_id, reason, created_at)
select '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'other', '2026-11-28 10:00:00.123456+00'
from generate_series(1, 3);
insert into public.reports (reporter_id, reported_id, reason, created_at)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'threat', now() + interval '1 day');
update public.profiles set is_suspended = false, suspended_reason = null where id = '00000000-0000-0000-0000-000000000002';
create temp table qp (pos int, id uuid, priority int, cursor_created_at text);
grant all on qp to authenticated;
set role authenticated;
select t.ok(not exists (
    select 1 from (select is_serious, lag(is_serious) over (order by ord) as prev
                   from (select q.is_serious, row_number() over () as ord from public.admin_report_queue() q) x) y
    where is_serious and prev = false)
  and (select bool_or(reason = 'threat' and is_serious) from public.admin_report_queue()),
  'serious reports come before all others, even the newest one');
-- Walk the whole queue two rows at a time and compare with one big page.
do $d$
declare
  last record;
  n int := 0;
  got int;
begin
  loop
    select * into last from qp order by pos desc limit 1;
    insert into qp
      select n + row_number() over (), q.id, q.priority, q.cursor_created_at
      from public.admin_report_queue(
        p_after_priority := last.priority,
        p_after_created_at := last.cursor_created_at::timestamptz,
        p_after_id := last.id,
        p_limit := 2) q;
    get diagnostics got = row_count;
    exit when got = 0;
    n := n + got;
  end loop;
end $d$;
select t.ok((select array_agg(id order by pos) from qp) = (select array_agg(id) from public.admin_report_queue(p_limit := 200)),
  'keyset pages reach every report exactly once and in order, even with equal timestamps');
reset role;
select t.ok(exists (select 1 from qp where cursor_created_at like '%.123456Z'), 'the cursor keeps microseconds');
update public.reports set status = 'dismissed', resolved_at = now()
  where reported_id = '00000000-0000-0000-0000-000000000002' and reporter_id = '00000000-0000-0000-0000-000000000001';
update public.profiles set is_suspended = false, suspended_reason = null where id = '00000000-0000-0000-0000-000000000002';

-- suspensions
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000000003', '  x ') $q$)
  like '%reason_required%', 'a suspension needs a reason');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-00000000000e', 'testing') $q$)
  like '%self_moderation%', 'an admin cannot suspend herself');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-0000000000ff', 'testing') $q$)
  like '%account_not_found%', 'suspending an unknown account fails');

-- B11: a suspended account keeps no open request and cannot accept one
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  values ((select id from ml), '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'hello');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000000003', ' fake photos ') $q$) is null,
  'an admin suspends an account');
select t.ok((select is_suspended and suspended_reason = 'fake photos' from public.profiles where id = '00000000-0000-0000-0000-000000000003'),
  'the suspension stores the trimmed reason');
select t.ok(not exists (select 1 from public.connection_requests
  where '00000000-0000-0000-0000-000000000003' in (owner_id, requester_id) and status in ('pending', 'accepted')),
  'the suspension closes her open requests');
-- Fixture: a pending request to the suspended owner, which the T9 interaction guard would refuse.
select t.ok(t.err(current_user, $q$ insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  values ((select id from ml), '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'x') $q$)
  like '%listing_unavailable%', 'no request can be written to a suspended account (T9 guard)');
alter table public.connection_requests disable trigger connection_requests_interaction_guard;
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  values ((select id from ml), '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'again');
alter table public.connection_requests enable trigger connection_requests_interaction_guard;
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.ok(t.err('authenticated', $q$ select public.respond_to_request(
    (select id from public.connection_requests where owner_id = auth.uid() and status = 'pending'), true) $q$)
  like '%cannot_meet%', 'a suspended account cannot accept a request (respond_to_request, #9)');
reset role;
delete from public.connection_requests where message = 'again';
select t.as_user('00000000-0000-0000-0000-00000000000e');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000000003', 'again') $q$)
  like '%already_suspended%', 'an account cannot be suspended twice');
select t.ok(exists (select 1 from public.moderation_log where action = 'suspend_account'
  and admin_id = '00000000-0000-0000-0000-00000000000e' and target_user_id = '00000000-0000-0000-0000-000000000003'
  and reason = 'fake photos'), 'the suspension is in the audit log');

select t.ok(t.err('authenticated', $q$ select public.admin_unsuspend_account('00000000-0000-0000-0000-000000000003', 'appeal accepted') $q$) is null,
  'an admin lifts a suspension');
select t.ok((select not is_suspended and suspended_reason is null from public.profiles where id = '00000000-0000-0000-0000-000000000003'),
  'the account is active again');
select t.ok(exists (select 1 from public.blocks where blocker_id = '00000000-0000-0000-0000-000000000002'
  and blocked_id = '00000000-0000-0000-0000-000000000003'), 'unsuspending does not undo the reporter''s block');
select t.ok(exists (select 1 from public.moderation_log where action = 'unsuspend_account'
  and details ->> 'previous_reason' = 'fake photos'), 'the unsuspension is logged with the earlier reason');
select t.ok(t.err('authenticated', $q$ select public.admin_unsuspend_account('00000000-0000-0000-0000-000000000003', 'again') $q$)
  like '%not_suspended%', 'an active account cannot be unsuspended');

-- listings (B9)
update public.listings set status = 'active' where id = (select id from ml);
select t.ok(t.err('authenticated', $q$ select public.admin_hide_listing((select id from ml), 'contact details in text') $q$) is null,
  'an admin hides a listing');
select t.ok((select status from public.listings where id = (select id from ml)) = 'hidden', 'the listing is hidden');
select t.ok(t.err('authenticated', $q$ select public.admin_hide_listing((select id from ml), 'again') $q$) like '%already_hidden%',
  'a hidden listing cannot be hidden again');
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.ok(t.err('authenticated', $q$ update public.listings set status = 'active' where owner_id = auth.uid() $q$)
  like '%listing_hidden_by_moderation%', 'the owner cannot unhide it herself');
select t.ok(t.err('authenticated', $q$ delete from public.listings where owner_id = auth.uid() $q$)
  like '%listing_hidden_by_moderation%', 'the owner cannot delete a hidden listing');
select t.ok(t.err('authenticated', $q$ insert into public.listings (owner_id, status, title, country_code, city)
  values (auth.uid(), 'active', 'Listing 3', 'PL', 'Warszawa') $q$) is not null
  and (select count(*) from public.listings where owner_id = '00000000-0000-0000-0000-000000000003') = 1,
  'and cannot publish the same text again under a new listing');
select t.as_user('00000000-0000-0000-0000-00000000000e');
select t.ok(t.err('authenticated', $q$ select public.admin_unhide_listing((select id from ml), 'text fixed') $q$) is null,
  'an admin unhides a listing');
select t.ok((select status from public.listings where id = (select id from ml)) = 'paused',
  'unhiding brings the listing back paused');
select t.ok(t.err('authenticated', $q$ select public.admin_unhide_listing((select id from ml), 'again') $q$) like '%not_hidden%',
  'only hidden listings can be unhidden');

-- report decisions (B14)
select t.ok(t.err('authenticated', $q$ select public.admin_set_report_status((select id from mr), 'open') $q$) like '%invalid_status%',
  'a report cannot be reopened from the panel');
select t.ok(t.err('authenticated', $q$ select public.admin_set_report_status((select id from mr), 'resolved', 'handled') $q$) is null,
  'an admin resolves a report');
select t.ok((select status = 'resolved' and resolved_at is not null from public.reports where id = (select id from mr)),
  'the report is closed with a timestamp');
select t.ok(t.err('authenticated', $q$ select public.admin_set_report_status((select id from mr), 'resolved') $q$) like '%status_unchanged%',
  'setting the same status twice fails');
select t.ok(t.err('authenticated', $q$ select public.admin_set_report_status((select id from mr), 'reviewing') $q$) like '%invalid_status%',
  'a closed report cannot go back to review');
select t.ok(exists (select 1 from public.moderation_log where action = 'set_report_status'
  and target_report_id = (select id from mr) and details = '{"from": "open", "to": "resolved"}'), 'the status change is logged');

set role authenticated;
select t.ok((select array_agg(action order by id desc) from public.admin_moderation_log()) =
  array['set_report_status', 'unhide_listing', 'hide_listing', 'unsuspend_account', 'suspend_account']::public.moderation_action[],
  'the audit log lists every action, newest first');
select t.ok((select count(*) from public.admin_moderation_log(p_limit := 2)) = 2
  and (select count(*) from public.admin_moderation_log(p_before_id := (select min(id) from public.admin_moderation_log(p_limit := 2)))) = 3,
  'the audit log pages by id');
select t.ok((select count(*) from public.admin_moderation_log(p_target_user_id := '00000000-0000-0000-0000-00000000000a')) = 0,
  'the audit log filters by account');
reset role;

-- B10: no self-moderation, and a suspended admin loses the panel
reset role;
insert into public.reports (reporter_id, reported_id, reason) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000f', 'threat');
create temp table fr as select id from public.reports where reported_id = '00000000-0000-0000-0000-00000000000f';
grant select on fr to authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000f');
select t.ok(t.err('authenticated', $q$ select public.admin_set_report_status((select id from fr), 'dismissed') $q$)
  like '%self_moderation%', 'an admin cannot decide a report about herself');
select t.ok(t.err('authenticated', $q$ select public.admin_unsuspend_account('00000000-0000-0000-0000-00000000000f', 'mine') $q$)
  like '%self_moderation%', 'an admin cannot unsuspend herself');
select t.as_user('00000000-0000-0000-0000-00000000000e');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-00000000000f', 'abuse of powers') $q$) is null,
  'one admin can suspend another');
select t.as_user('00000000-0000-0000-0000-00000000000f');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000000001', 'revenge') $q$)
  like '%not_admin%', 'a suspended admin cannot act');
select t.ok(t.err('authenticated', $q$ select * from public.admin_report_queue() $q$) like '%not_admin%',
  'a suspended admin cannot read the queue');
set role authenticated;
select t.ok(not (public.admin_whoami() ->> 'is_admin')::boolean, 'a suspended admin is told she has no access');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000e');

-- the audit log (B15)
select t.ok(t.err('postgres', $q$ update public.moderation_log set reason = 'rewritten' $q$) like '%append_only%',
  'nobody can rewrite the audit log');
select t.ok(t.err('postgres', $q$ update public.moderation_log set admin_id = null $q$) like '%append_only%',
  'nobody can erase who acted while her account exists');
select t.ok(t.err('postgres', $q$ delete from public.moderation_log $q$) like '%append_only%',
  'nobody can delete from the audit log');
select t.ok(t.err('postgres', $q$ truncate public.moderation_log $q$) like '%append_only%',
  'nobody can truncate the audit log');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000e';
select t.ok((select count(*) from public.moderation_log where admin_id is null) = 6,
  'the audit log survives the admin''s account being deleted');
select set_config('request.jwt.claims', '', false);
