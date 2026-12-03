-- Meeting rules defined once (T11): meeting_rules() values, error code lists and no leftover copies.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).
reset role;

-- ---------------------------------------------------------------- the rules the app reads
select t.as_user('00000000-0000-0000-0000-00000000000b');
create temp table t11_rules (r jsonb);
grant insert on t11_rules to authenticated;
select t.ok(t.err('authenticated', 'insert into t11_rules select public.meeting_rules()') is null,
  'a signed-in member can read the meeting rules');
select t.ok((select r from t11_rules) @> jsonb_build_object(
    'join_opens_before_minutes', 10, 'join_closes_after_minutes', 720, 'reserved_minutes', 60,
    'booking_notice_minutes', 30, 'booking_step_minutes', 30),
  'the rules keep the windows the copies had: opens 10 min early, over after 12 h, 60 min reserved, 30 min notice and grid');
select t.ok((select r -> 'join_errors' from t11_rules) = '["meeting_not_found", "meeting_not_active", "too_early", "meeting_over"]'::jsonb,
  'the rules list the join error codes');
select t.ok(jsonb_array_length((select r -> 'booking_errors' from t11_rules)) = 9, 'the rules list the booking error codes');
select t.ok(t.err('anon', 'select public.meeting_rules()') like '%permission denied%', 'guests cannot read the rules');
select t.ok(t.err('authenticated', 'select public.booking_notice()') like '%permission denied%', 'the single rules are internal');
select t.ok(t.err('authenticated', $q$ select public.booking_start_problem(auth.uid(), auth.uid(), now()) $q$) like '%permission denied%',
  'clients cannot probe the booking rule for other women');
reset role;
drop table t11_rules;

-- ---------------------------------------------------------------- every raised code is listed
-- Codes raised in a function body: `raise exception 'code'` plus the codes booking_start_problem returns.
create function t.t11_codes(p_names text[]) returns text[] language sql as $$
  select coalesce(array_agg(distinct c order by c), '{}') from (
    select (regexp_matches(p.prosrc, 'raise exception ''([a-z_]+)''', 'g'))[1] as c
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(p_names)
    union
    select (regexp_matches(p.prosrc, 'then ''([a-z_]+)''', 'g'))[1]
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(p_names)
  ) x
$$;
select t.ok(t.t11_codes(array['meeting_for_join']) <@ public.meeting_join_errors()
        and public.meeting_join_errors() <@ t.t11_codes(array['meeting_for_join']),
  'meeting_join_errors() lists exactly the codes meeting_for_join raises');
-- The charge goes through spend_credit (T10); of its codes only insufficient_credits can reach a
-- booking, because book_meeting always passes a spend reason and a positive amount.
select t.ok('insufficient_credits' = any(t.t11_codes(array['spend_credit'])), 'spend_credit raises insufficient_credits');
select t.ok((t.t11_codes(array['book_meeting', 'booking_start_problem']) || array['insufficient_credits']) <@ public.booking_errors()
        and public.booking_errors() <@ (t.t11_codes(array['book_meeting', 'booking_start_problem']) || array['insufficient_credits']),
  'booking_errors() lists exactly the codes booking raises');
drop function t.t11_codes(text[]);

-- ---------------------------------------------------------------- no copies left
select t.ok(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '') from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('book_meeting', 'bookable_starts', 'meeting_for_join', 'finish_past_meetings', 'notify_on_meeting',
                       'booking_start_problem', 'meeting_cost')
     and p.prosrc ~ 'interval ''') = '',
  'the meeting functions read the windows from the rules, not their own interval literals');
select t.ok(
  (select prosrc from pg_proc where proname = 'bookable_starts') like '%booking_start_problem%'
  and (select prosrc from pg_proc where proname = 'book_meeting') like '%booking_start_problem%',
  'bookable_starts and book_meeting share one start-time rule');

-- ---------------------------------------------------------------- the shared rule itself
create temp table t11_slot as
  select '00000000-0000-0000-0000-000000000001'::uuid as owner, '00000000-0000-0000-0000-00000000000b'::uuid as requester,
         date_trunc('day', now()) + interval '20 days 9 hours' as at;
insert into public.availability_slots (owner_id, starts_at, ends_at)
  select owner, at, at + interval '2 hours' from t11_slot;
select t.ok(public.booking_start_problem(owner, requester, now() + interval '29 minutes') = 'too_soon', 'less than the notice is too soon')
  from t11_slot;
select t.ok(public.booking_start_problem(owner, requester, at - interval '1 hour') = 'slot_unavailable', 'outside her free time is unavailable')
  from t11_slot;
select t.ok(public.booking_start_problem(owner, requester, at + interval '61 minutes') = 'slot_unavailable',
  'a start whose reserved hour runs past her free time is unavailable') from t11_slot;
select t.ok(public.booking_start_problem(owner, requester, at + interval '1 hour') is null, 'the last start that fits is free')
  from t11_slot;
-- Fixture: her other meeting, written directly for a pair the T9 interaction guard would refuse.
alter table public.meetings disable trigger meetings_interaction_guard;
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at)
  select (select id from public.connection_requests r where r.owner_id = s.owner and r.requester_id = s.requester limit 1),
         owner, '00000000-0000-0000-0000-000000000002', at, at + interval '1 hour'
  from t11_slot s;
alter table public.meetings enable trigger meetings_interaction_guard;
select t.ok(public.booking_start_problem(owner, requester, at + interval '30 minutes') = 'slot_taken', 'an overlap with her other meeting is taken')
  from t11_slot;
select t.ok(public.booking_start_problem(owner, requester, at + interval '1 hour') is null, 'back-to-back with it is free')
  from t11_slot;
delete from public.meetings where starts_at = (select at from t11_slot);
delete from public.availability_slots where starts_at = (select at from t11_slot);
drop table t11_slot;
