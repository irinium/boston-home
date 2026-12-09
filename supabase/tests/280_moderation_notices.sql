-- B44: statement of reasons (DSA art. 17) for suspensions and hidden listings.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

-- ---------------------------------------------------------------- fixtures
-- nora (listing owner), dana (device ban), vera (automatic suspension), lena (reporter); mods is a moderator.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000b44a01', 'nora@example.com'),
  ('00000000-0000-0000-0000-000000b44a02', 'dana@example.com'),
  ('00000000-0000-0000-0000-000000b44a03', 'vera@example.com'),
  ('00000000-0000-0000-0000-000000b44a04', 'lena@example.com'),
  ('00000000-0000-0000-0000-000000b44a05', null);
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-000000b44a05');
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  values ('00000000-0000-0000-0000-000000b44a01', 1, true);
insert into public.listing_consents (user_id, policy_version) values ('00000000-0000-0000-0000-000000b44a01', 1);
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng)
  values ('00000000-0000-0000-0000-000000b44a01', 'active', 'Listing b44', 'PL', 'Lublin', 51.25, 22.57);
create temp table b44_listing as select id from public.listings where owner_id = '00000000-0000-0000-0000-000000b44a01';
grant select on b44_listing to authenticated;

-- ---------------------------------------------------------------- the table is private
select t.as_user('00000000-0000-0000-0000-000000b44a01');
select t.ok(t.err('authenticated', $q$ select * from public.moderation_notices $q$) like '%permission denied%',
  'members cannot read the notices table directly');
select t.ok(t.err('authenticated', $q$ select public.require_notice('other', 'x') $q$) like '%permission denied%',
  'members cannot call the notice check');

-- ---------------------------------------------------------------- a moderator suspends with a rule and facts
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
select t.as_user('00000000-0000-0000-0000-000000b44a05');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000b44a01', 'abuse', 'nonsense') $q$)
  like '%invalid_ground%', 'an unknown rule is refused');
select t.ok(t.err('authenticated', format($q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000b44a01', 'abuse', 'threats', %L) $q$, repeat('x', 1001)))
  like '%statement_too_long%', 'facts over 1000 characters are refused');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000b44a01',
  'threats in requests r1 r2', 'threats', '  You wrote threatening messages in two requests.  ') $q$) is null,
  'a moderator suspends with a rule and the facts');
reset role;
select t.ok((select count(*) = 1 and bool_and(ground = 'threats' and statement = 'You wrote threatening messages in two requests.'
    and not automated and lifted_at is null)
  from public.moderation_notices where user_id = '00000000-0000-0000-0000-000000b44a01' and restriction = 'account_suspended'),
  'the suspension has one open notice with the rule and the trimmed facts, not automated');
select t.ok((select details ->> 'ground' from public.moderation_log
  where target_user_id = '00000000-0000-0000-0000-000000b44a01' and action = 'suspend_account' order by id desc limit 1) = 'threats',
  'the moderation log records the rule');

-- She reads it; nobody else does.
select t.as_user('00000000-0000-0000-0000-000000b44a01');
set role authenticated;
select t.ok((select count(*) = 1 and bool_and(restriction = 'account_suspended' and ground = 'threats' and lifted_at is null)
  from public.my_moderation_notices()), 'she reads her notice');
reset role;
select t.as_user('00000000-0000-0000-0000-000000b44a04');
set role authenticated;
select t.ok((select count(*) from public.my_moderation_notices()) = 0, 'another member sees no notices of hers');
reset role;
select t.as_user(null);
select t.ok(t.err('anon', $q$ select * from public.my_moderation_notices() $q$) like '%permission denied%',
  'guests cannot call it');

-- Lifting stamps the notice; it stays visible for 30 days.
select t.as_user('00000000-0000-0000-0000-000000b44a05');
select t.ok(t.err('authenticated', $q$ select public.admin_unsuspend_account('00000000-0000-0000-0000-000000b44a01', 'appeal accepted') $q$) is null,
  'a moderator lifts the suspension');
reset role;
select t.ok((select lifted_at is not null from public.moderation_notices
  where user_id = '00000000-0000-0000-0000-000000b44a01' and restriction = 'account_suspended'), 'lifting stamps lifted_at');
select t.as_user('00000000-0000-0000-0000-000000b44a01');
set role authenticated;
select t.ok((select count(*) = 1 and bool_and(lifted_at is not null) from public.my_moderation_notices()),
  'a lifted notice stays visible to her');
reset role;
update public.moderation_notices set lifted_at = now() - interval '31 days'
  where user_id = '00000000-0000-0000-0000-000000b44a01';
set role authenticated;
select t.ok((select count(*) from public.my_moderation_notices()) = 0, 'a notice lifted over 30 days ago is no longer shown');
reset role;

-- The two-argument call (an older admin panel) still works, with the rule 'other' and no facts.
select t.as_user('00000000-0000-0000-0000-000000b44a05');
select t.ok(t.err('authenticated', $q$ select public.admin_suspend_account('00000000-0000-0000-0000-000000b44a01', 'again') $q$) is null,
  'the two-argument suspend still works');
reset role;
select t.ok((select ground = 'other' and statement is null from public.moderation_notices
  where user_id = '00000000-0000-0000-0000-000000b44a01' and restriction = 'account_suspended' and lifted_at is null),
  'a second suspension gets its own open notice (rule other, no facts)');
select t.as_user('00000000-0000-0000-0000-000000b44a05');
select t.ok(t.err('authenticated', $q$ select public.admin_unsuspend_account('00000000-0000-0000-0000-000000b44a01', 'done') $q$) is null,
  'lifted again');
reset role;

-- ---------------------------------------------------------------- hiding a listing
select t.as_user('00000000-0000-0000-0000-000000b44a05');
select t.ok(t.err('authenticated', $q$ select public.admin_hide_listing((select id from b44_listing), 'phone number in text',
  'commerce', '') $q$) is null, 'a moderator hides a listing with a rule and no facts');
reset role;
select t.ok((select count(*) = 1 and bool_and(ground = 'commerce' and statement is null and user_id = '00000000-0000-0000-0000-000000b44a01')
  from public.moderation_notices where listing_id = (select id from b44_listing) and lifted_at is null),
  'the hide has one open notice for the owner; empty facts are stored as none');
select t.ok((select data ->> 'hidden' from public.email_outbox
  where user_id = '00000000-0000-0000-0000-000000b44a01' and kind = 'listing_paused' order by id desc limit 1) = 'true',
  'the hide email says it was hidden, so it points to the reason in the app');
select t.as_user('00000000-0000-0000-0000-000000b44a05');
select t.ok(t.err('authenticated', $q$ select public.admin_unhide_listing((select id from b44_listing), 'fixed') $q$) is null,
  'a moderator restores the listing');
reset role;
select t.ok((select lifted_at is not null from public.moderation_notices where listing_id = (select id from b44_listing)),
  'restoring the listing stamps lifted_at');

-- ---------------------------------------------------------------- automatic suspensions
select public.suspend_for_device_ban('00000000-0000-0000-0000-000000b44a02');
select t.ok((select count(*) = 1 and bool_and(ground = 'banned_device' and automated and statement is null)
  from public.moderation_notices where user_id = '00000000-0000-0000-0000-000000b44a02'),
  'a device ban leaves an automated notice');

insert into public.reports (reporter_id, reported_id, reason, details)
  values ('00000000-0000-0000-0000-000000b44a04', '00000000-0000-0000-0000-000000b44a03', 'threat', 'test');
update public.profiles set is_suspended = true, suspended_reason = 'auto: report ' || (
  select id from public.reports where reported_id = '00000000-0000-0000-0000-000000b44a03')
where id = '00000000-0000-0000-0000-000000b44a03';
select t.ok((select count(*) = 1 and bool_and(ground = 'threats' and automated)
  from public.moderation_notices where user_id = '00000000-0000-0000-0000-000000b44a03'),
  'an automatic suspension after a report takes the rule from the report reason');

-- ---------------------------------------------------------------- explaining a restriction in force
select t.as_user('00000000-0000-0000-0000-000000b44a04');
select t.ok(t.err('authenticated', $q$ select public.admin_explain_suspension('00000000-0000-0000-0000-000000b44a03',
  'checked the report', 'harassment', 'x') $q$) is not null, 'a member cannot explain a suspension');
select t.as_user('00000000-0000-0000-0000-000000b44a05');
select t.ok(t.err('authenticated', $q$ select public.admin_explain_suspension('00000000-0000-0000-0000-000000b44a03',
  'checked the report', 'harassment', 'Repeated insulting messages after she was asked to stop.') $q$) is null,
  'a moderator adds the rule and the facts to an automatic suspension');
select t.ok(t.err('authenticated', $q$ select public.admin_explain_suspension('00000000-0000-0000-0000-000000b44a04',
  'checked', 'other', '') $q$) like '%not_suspended%', 'an account that is not suspended has nothing to explain');
select t.ok(t.err('authenticated', $q$ select public.admin_explain_hidden_listing((select id from b44_listing),
  'checked', 'commerce', '') $q$) like '%not_hidden%', 'a listing that is not hidden has nothing to explain');
reset role;
select t.ok((select count(*) = 1 and bool_and(ground = 'harassment' and automated and reviewed_at is not null
    and statement = 'Repeated insulting messages after she was asked to stop.')
  from public.moderation_notices where user_id = '00000000-0000-0000-0000-000000b44a03'),
  'the open notice keeps one row, still marked automatic, now with the rule, the facts and the review time');
select t.ok((select is_suspended from public.profiles where id = '00000000-0000-0000-0000-000000b44a03'),
  'explaining does not change the suspension');
select t.ok(exists (select 1 from public.moderation_log where action = 'explain_suspension'
  and target_user_id = '00000000-0000-0000-0000-000000b44a03'), 'the explanation is in the moderation log');
select t.as_user('00000000-0000-0000-0000-000000b44a03');
select t.ok((select reviewed_at is not null and ground = 'harassment' from public.my_moderation_notices()),
  'she sees the rule and when a moderator reviewed it');
reset role;

-- ---------------------------------------------------------------- export
select t.ok(jsonb_array_length(public.export_user_data('00000000-0000-0000-0000-000000b44a03') -> 'moderation_notices') = 1,
  'the data export includes her notices');

-- ---------------------------------------------------------------- clean up
update public.profiles set is_suspended = false
  where id in ('00000000-0000-0000-0000-000000b44a02', '00000000-0000-0000-0000-000000b44a03');
select set_config('request.jwt.claims', '', false);
select t.as_user(null);
