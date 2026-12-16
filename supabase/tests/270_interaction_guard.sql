-- T9: one interaction guard (can_interact) and the role x action matrix every interaction must pass.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

-- ---------------------------------------------------------------- fixtures
-- rita (requester) and olga (listing owner) are two members; mia and nina are moderators.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'rita@example.com'),
  ('00000000-0000-0000-0000-0000000009a2', 'olga@example.com'),
  ('00000000-0000-0000-0000-0000000009a3', null),
  ('00000000-0000-0000-0000-0000000009a4', null);
insert into public.admin_users (user_id) values
  ('00000000-0000-0000-0000-0000000009a3'), ('00000000-0000-0000-0000-0000000009a4');
create temp table t9_member (id uuid primary key);
insert into t9_member values ('00000000-0000-0000-0000-0000000009a1'), ('00000000-0000-0000-0000-0000000009a2');
update public.profiles set verification_status = 'verified', display_name = 'User ' || right(id::text, 2),
  age_band = '35_44', photo_path = id || '/face.jpg', languages = '{uk,en}'
where id in (select id from t9_member);
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
select 'profile-photos', photo_path, id, 'approved', now() from public.profiles where id in (select id from t9_member);
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed) select id, 1, true from t9_member;
insert into public.listing_consents (user_id, policy_version) select id, 1 from t9_member;
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng)
select id, 'active', 'Listing ' || right(id::text, 2), 'PL', 'Lublin', 51.25, 22.57 from t9_member;
insert into public.availability_slots (owner_id, starts_at, ends_at) values ('00000000-0000-0000-0000-0000000009a2',
  date_trunc('day', now()) + interval '2 days 10 hours', date_trunc('day', now()) + interval '2 days 14 hours');
-- Both have a live sign-in session and a phone, so pushes can reach them.
insert into auth.sessions (id, user_id) select ('10000000' || substr(id::text, 9))::uuid, id from t9_member;
insert into auth.refresh_tokens (session_id) select ('10000000' || substr(id::text, 9))::uuid from t9_member;
insert into public.push_tokens (token, user_id, platform, session_id)
select 'ExponentPushToken[t9-' || right(id::text, 3) || '-phone]', id, 'ios', ('10000000' || substr(id::text, 9))::uuid from t9_member;

-- rita's accepted request to olga, olga's pending request to rita, and their meeting about to start.
create temp table t9_ids (name text primary key, id uuid);
insert into t9_ids values ('accepted', gen_random_uuid()), ('pending', gen_random_uuid()), ('meeting', gen_random_uuid());
grant select on t9_ids to authenticated, service_role;
create function t.t9(p_name text) returns uuid language sql stable as $$ select id from t9_ids where name = p_name $$;
grant execute on function t.t9(text) to authenticated, service_role;
insert into public.connection_requests (id, listing_id, owner_id, requester_id, status)
values (t.t9('accepted'), t.lid('00000000-0000-0000-0000-0000000009a2'),
  '00000000-0000-0000-0000-0000000009a2', '00000000-0000-0000-0000-0000000009a1', 'accepted');
insert into public.connection_requests (id, listing_id, owner_id, requester_id)
values (t.t9('pending'), t.lid('00000000-0000-0000-0000-0000000009a1'),
  '00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2');
insert into public.meetings (id, request_id, owner_id, requester_id, starts_at, ends_at)
values (t.t9('meeting'), t.t9('accepted'), '00000000-0000-0000-0000-0000000009a2', '00000000-0000-0000-0000-0000000009a1',
  now() + interval '5 minutes', now() + interval '35 minutes');
select t.ok((select count(*) from public.notification_outbox where ref_id in (t.t9('pending'), t.t9('meeting'))) = 4,
  'the request and the meeting queued their pushes');
select t.ok(exists (select 1 from public.email_outbox where ref_id = t.t9('pending') and kind = 'request_received'),
  'the request queued its email');

-- Runs `sql` as `role` inside a block that is always rolled back: returns 'allowed' when it ran
-- through, or the error it raised. Nothing an allowed call writes stays behind.
create function t.try(p_role text, p_sql text) returns text language plpgsql as $$
declare
  res text;
begin
  res := t.err(p_role, format('do $try$ begin %s; raise exception %L; end $try$', p_sql, 't9_allowed'));
  return case when res = 't9_allowed' then 'allowed' else res end;
end $$;
grant execute on function t.try(text, text) to authenticated, service_role;

-- ---------------------------------------------------------------- the role x action matrix
-- Every way two members interact, run for real, in each state of the pair. "allowed" in a refused
-- state, or a refusal in the active state, fails the run. Ending triggers (a block declines requests,
-- a suspension cancels meetings) are bypassed while the state is set, so the guard alone is tested.
create temp table t9_state (name text primary key, ord int, allowed boolean, setup text, teardown text);
insert into t9_state values
  ('active pair', 1, true, '', ''),
  ('requester suspended', 2, false,
   $$update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000009a1'$$,
   $$update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000009a1'$$),
  ('owner suspended', 3, false,
   $$update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000009a2'$$,
   $$update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000009a2'$$),
  ('requester blocked the owner', 4, false,
   $$insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2')$$,
   $$delete from public.blocks where blocker_id = '00000000-0000-0000-0000-0000000009a1' and blocked_id = '00000000-0000-0000-0000-0000000009a2'$$),
  ('owner blocked the requester', 5, false,
   $$insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000009a2', '00000000-0000-0000-0000-0000000009a1')$$,
   $$delete from public.blocks where blocker_id = '00000000-0000-0000-0000-0000000009a2' and blocked_id = '00000000-0000-0000-0000-0000000009a1'$$);

-- One row per entry point: who calls it, the call, and how a refusal shows. A refusal is an error
-- that matches `refused`; for set-returning reads it is an empty result (checked as 'empty').
create temp table t9_action (name text primary key, interaction public.interaction, role text, as_user uuid, call text, refused text);
insert into t9_action values
  ('send a request (send_connection_request)', 'request', 'authenticated', '00000000-0000-0000-0000-0000000009a1',
   $$perform public.send_connection_request(t.lid('00000000-0000-0000-0000-0000000009a2'), 'Hello, let us talk about the home')$$,
   '(listing_unavailable|verification_required)'),
  ('accept a request (respond_to_request)', 'accept', 'authenticated', '00000000-0000-0000-0000-0000000009a1',
   $$perform public.respond_to_request(t.t9('pending'), true)$$, 'cannot_meet'),
  ('book a meeting (book_meeting)', 'book', 'authenticated', '00000000-0000-0000-0000-0000000009a1',
   $$perform public.book_meeting(t.t9('accepted'), date_trunc('day', now()) + interval '2 days 11 hours', 0)$$, 'cannot_meet'),
  ('list free times (bookable_starts)', 'book', 'authenticated', '00000000-0000-0000-0000-0000000009a1',
   $$if not exists (select 1 from public.bookable_starts(t.t9('accepted'))) then raise exception 'empty'; end if$$, 'empty'),
  ('requester joins the call (meeting_for_join)', 'join', 'service_role', null,
   $$perform * from public.meeting_for_join(t.t9('meeting'), '00000000-0000-0000-0000-0000000009a1')$$, 'meeting_not_active'),
  ('owner joins the call (meeting_for_join)', 'join', 'service_role', null,
   $$perform * from public.meeting_for_join(t.t9('meeting'), '00000000-0000-0000-0000-0000000009a2')$$, 'meeting_not_active'),
  ('push about the request or meeting (notification_deliverable)', 'notify', current_user, null,
   $$if exists (select 1 from public.notification_outbox o where o.ref_id in (t.t9('pending'), t.t9('meeting'))
       and not public.notification_deliverable(o)) then raise exception 'not_deliverable'; end if$$, 'not_deliverable'),
  ('request email (email_deliverable)', 'notify', current_user, null,
   $$if exists (select 1 from public.email_outbox o where o.ref_id = t.t9('pending') and o.kind = 'request_received'
       and not public.email_deliverable(o)) then raise exception 'not_deliverable'; end if$$, 'not_deliverable'),
  ('write a request row directly (table guard)', 'request', current_user, null,
   $$insert into public.connection_requests (listing_id, owner_id, requester_id)
     values (t.lid('00000000-0000-0000-0000-0000000009a2'), '00000000-0000-0000-0000-0000000009a2', '00000000-0000-0000-0000-0000000009a1')$$,
   'listing_unavailable'),
  ('accept a request row directly (table guard)', 'accept', current_user, null,
   $$update public.connection_requests set status = 'accepted' where id = t.t9('pending')$$, 'cannot_meet'),
  ('write a meeting row directly (table guard)', 'book', current_user, null,
   $$insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at)
     values (t.t9('pending'), '00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2',
       now() + interval '3 days', now() + interval '3 days 1 hour')$$, 'cannot_meet');

do $$
declare
  st record;
  act record;
  res text;
  is_refused boolean;
begin
  for st in select * from t9_state order by ord loop
    set local session_replication_role = replica;
    if st.setup <> '' then execute st.setup; end if;
    set local session_replication_role = origin;

    -- The guard itself, for each member action, in both directions.
    perform t.ok(public.can_interact('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2', a) = st.allowed
             and public.can_interact('00000000-0000-0000-0000-0000000009a2', '00000000-0000-0000-0000-0000000009a1', a) = st.allowed,
      format('%s: can_interact(%s) is %s', st.name, a, st.allowed))
    from unnest(enum_range(null::public.interaction)) a where a <> 'moderate';
    perform t.ok(public.can_meet('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2') = st.allowed,
      format('%s: can_meet follows the guard', st.name));
    -- A moderator acts whatever the pair state is.
    perform t.ok(public.can_interact('00000000-0000-0000-0000-0000000009a3', '00000000-0000-0000-0000-0000000009a1', 'moderate'),
      format('%s: a moderator can still act on the member', st.name));

    for act in select * from t9_action order by name loop
      perform t.as_user(act.as_user);
      res := t.try(act.role, act.call);
      perform t.as_user(null);
      is_refused := res ~ act.refused;
      if is_refused = st.allowed then
        raise exception 'FAIL: % / %: expected %, got %', st.name, act.name,
          case when st.allowed then 'allowed' else 'refused' end, res;
      end if;
      raise notice 'ok - % / %: %', st.name, act.name, case when st.allowed then 'allowed' else 'refused' end;
    end loop;

    set local session_replication_role = replica;
    if st.teardown <> '' then execute st.teardown; end if;
    set local session_replication_role = origin;
  end loop;
end $$;

-- Every interaction kind has at least one entry point in the matrix (moderation is checked below).
select t.ok((select count(*) from unnest(enum_range(null::public.interaction)) a
  where a <> 'moderate' and a not in (select interaction from t9_action)) = 0, 'the matrix covers every member interaction');

-- ---------------------------------------------------------------- edges of the rule
select t.ok(not public.can_interact('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a1', 'request'),
  'nobody interacts with herself');
select t.ok(not public.can_interact('00000000-0000-0000-0000-0000000009a1', null, 'book'), 'a member action needs the other woman');
select t.ok(not public.can_interact(null, '00000000-0000-0000-0000-0000000009a1', 'book'), 'and an actor');
select t.ok(not public.can_interact('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009ff', 'book'),
  'an unknown account cannot be interacted with');
select t.ok(not public.can_interact('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2', null),
  'an unknown action is refused');
select t.ok(not public.can_interact('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2', 'moderate'),
  'a member cannot moderate');
select t.ok(public.can_interact('00000000-0000-0000-0000-0000000009a3', null, 'moderate'), 'a moderator can act (no target)');
select t.ok(not public.can_interact('00000000-0000-0000-0000-0000000009a3', '00000000-0000-0000-0000-0000000009a3', 'moderate'),
  'a moderator cannot moderate herself');
select t.ok(t.err('authenticated', $q$ select public.can_interact(auth.uid(), auth.uid(), 'book') $q$) like '%permission denied%',
  'clients cannot call the guard directly');

-- ---------------------------------------------------------------- moderators through the admin RPCs
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
select t.as_user('00000000-0000-0000-0000-0000000009a3');
select t.ok(t.try('authenticated', $q$ perform public.admin_suspend_account('00000000-0000-0000-0000-0000000009a1', 'test') $q$) = 'allowed',
  'an active moderator suspends a member');
select t.ok(t.try('authenticated', $q$ perform public.admin_suspend_account('00000000-0000-0000-0000-0000000009a3', 'test') $q$) like '%self_moderation%',
  'a moderator cannot act on herself');
select t.as_user('00000000-0000-0000-0000-0000000009a1');
select t.ok(t.try('authenticated', $q$ perform public.admin_suspend_account('00000000-0000-0000-0000-0000000009a2', 'test') $q$) like '%not_admin%',
  'a member cannot use moderator actions');
reset role;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000009a4';
select t.ok(not public.can_interact('00000000-0000-0000-0000-0000000009a4', '00000000-0000-0000-0000-0000000009a1', 'moderate'),
  'a suspended moderator cannot moderate');
select t.as_user('00000000-0000-0000-0000-0000000009a4');
select t.ok(t.try('authenticated', $q$ perform public.admin_suspend_account('00000000-0000-0000-0000-0000000009a1', 'test') $q$) like '%not_admin%',
  'a suspended moderator is refused by the admin RPCs');
reset role;
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000009a4';
select set_config('request.jwt.claims', '', false);
select t.as_user(null);

-- ---------------------------------------------------------------- every function is classified
-- A function that reads or writes requests, meetings or the push and email queues either goes
-- through the guard (directly, through can_meet, or through the deliverable checks) or is listed
-- here as exempt with the reason. A new function fails this check until it is added to one list in
-- review, and a guarded one also needs a row in the matrix above.
create temp table t9_guarded (name text primary key, via text not null);
insert into t9_guarded values
  ('book_meeting', 'can_meet'),
  ('bookable_starts', 'can_meet'),
  ('claim_email_batch', 'email_deliverable'),
  ('claim_push_batch', 'notification_deliverable'),
  ('email_deliverable', 'can_interact'),
  ('guard_meeting_interaction', 'can_interact'),
  ('guard_request_interaction', 'can_interact'),
  ('meeting_for_join', 'can_meet'),
  ('notification_deliverable', 'can_interact'),
  ('notify_on_meeting', 'can_interact'),
  ('notify_on_request', 'can_interact'),
  ('respond_to_request', 'can_meet'),
  ('send_connection_request', 'can_interact');
create temp table t9_exempt (name text primary key, reason text not null);
insert into t9_exempt values
  ('after_block', 'ends interactions: a block declines requests and cancels meetings'),
  ('after_report', 'a report is always allowed and ends interactions'),
  ('answer_meeting_checkin', 'her own safety answer about a past meeting'),
  ('both_joined', 'read-only fact about a past meeting'),
  ('booking_start_problem', 'internal start-time rule; its callers book_meeting and bookable_starts check can_meet first'),
  ('cancel_meeting', 'ends an interaction'),
  ('detect_request_signals', 'moderation signal about a request already written'),
  ('email_on_user_deleted', 'goodbye email to the deleted account only'),
  ('emails_due', 'read-only queue size'),
  ('end_activity_on_suspension', 'ends interactions on suspension'),
  ('end_listing_requests', 'ends interactions when a listing goes away'),
  ('enforce_request_restriction', 'stricter per-account restriction on requests, on top of the guard'),
  ('enqueue_email', 'queue writer; email_deliverable decides at send time'),
  ('enqueue_notification', 'queue writer; notification_deliverable decides at send time'),
  ('expire_stale_requests', 'ends interactions'),
  ('export_user_data', 'her own data export'),
  ('finish_email_batch', 'marks claimed emails as sent'),
  ('finish_past_meetings', 'ends meetings in the past'),
  ('finish_push_batch', 'marks claimed pushes as sent'),
  ('guard_admin_user', 'staff account checks'),
  ('health_report', 'read-only operations counts'),
  ('incoming_request_senders', 'read-only sender card on her own incoming requests; skips blocked pairs itself'),
  ('listing_open_to_me', 'listing visibility rules of the owner'),
  ('meeting_price', 'read-only price'),
  ('met_in_video', 'trust badge from past meetings; skips suspended or blocked partners itself'),
  ('minimize_ended_requests', 'data minimisation of ended requests'),
  ('pair_met', 'read-only fact about past meetings'),
  ('pending_meeting_checkins', 'her own check-ins about past meetings'),
  ('prune_email_outbox', 'queue cleanup'),
  ('queue_inactivity_notices', 'retention emails to one account'),
  ('record_meeting_join', 'attendance evidence from the video provider, recorded whatever happens next'),
  ('request_met', 'read-only fact about past meetings'),
  ('same_text_evidence', 'moderation evidence'),
  ('set_email_settings', 'her own settings'),
  ('set_push_enabled', 'her own settings'),
  ('withdraw_request', 'ends an interaction');

select t.ok(
  (select coalesce(string_agg(distinct p.proname, ', ' order by p.proname), '') from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosrc ~ 'public\.(connection_requests|meetings|notification_outbox|email_outbox)\M'
     and p.proname not in (select name from t9_guarded)
     and p.proname not in (select name from t9_exempt)) = '',
  'every function that touches requests, meetings or the outboxes is classified as guarded or exempt (T9)');
select t.ok(
  (select coalesce(string_agg(g.name, ', ' order by g.name), '') from t9_guarded g
   where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname = g.name and p.prosrc ~ ('public\.' || g.via || '\('))) = '',
  'every guarded function calls the guard');
select t.ok(
  (select coalesce(string_agg(n.name, ', ' order by n.name), '') from
    (select name from t9_guarded union all select name from t9_exempt) n
   where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = n.name)) = '',
  'the lists name only existing functions');
-- Moderator actions: every admin RPC a client can call goes through require_admin, which reads the guard.
select t.ok(
  (select coalesce(string_agg(distinct p.proname, ', ' order by p.proname), '') from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%'
     and p.proname not in ('admin_access', 'admin_whoami')
     and has_function_privilege('authenticated', p.oid, 'execute')
     and p.prosrc !~ 'public\.require_admin\(\)') = '',
  'every admin RPC requires an active moderator');
select t.ok((select prosrc ~ 'public\.can_interact\(' from pg_proc where oid = 'public.admin_access(uuid)'::regprocedure)
  and (select prosrc ~ 'public\.can_interact\(' from pg_proc where oid = 'public.forbid_self_moderation(uuid, uuid)'::regprocedure),
  'moderator access and the self-moderation check read the guard');

-- ---------------------------------------------------------------- clean up
drop table t9_state, t9_action, t9_guarded, t9_exempt;
