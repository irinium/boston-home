-- Suspicious behaviour signals: bursts, new accounts mass-sending, blocked contact details, links,
-- reports, and the lower limit after a moderator confirms.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
insert into auth.users (id, created_at)
select ('00000000-0000-0000-0000-0000000000' || n)::uuid, now() - interval '30 days'
from unnest(array['21','22','23','24','25','26','31','32','33','34','35','36','37','38','39','40','41','42']) n;
update public.profiles set verification_status = 'verified', display_name = 'Member ' || right(id::text, 2),
  photo_path = id || '/face.jpg', created_at = now() - interval '30 days'
where id::text like '00000000-0000-0000-0000-0000000000__' and right(id::text, 2) between '21' and '42';
update public.profiles set created_at = now() - interval '2 hours' where id = '00000000-0000-0000-0000-000000000025';
-- They passed the sign-up gate, and the owners gave the art. 9 consent (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles
where id::text like '00000000-0000-0000-0000-0000000000__' and right(id::text, 2) between '21' and '42';
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles
where id::text like '00000000-0000-0000-0000-0000000000__' and right(id::text, 2) between '21' and '42';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng)
select ('00000000-0000-0000-0000-0000000000' || o)::uuid, 'active', 'Listing ' || o, 'PL', 'Kraków', 50.0614, 19.9366
from unnest(array['31','32','33','34','35','36','37','38','39','40','41','42']) o;
create function t.send(p_requester text, p_owner text, p_msg text default '', p_ago interval default '0') returns void
language sql as $$
  insert into public.connection_requests (listing_id, owner_id, requester_id, message, created_at)
  select l.id, l.owner_id, ('00000000-0000-0000-0000-0000000000' || p_requester)::uuid, p_msg, now() - p_ago
  from public.listings l where l.owner_id = ('00000000-0000-0000-0000-0000000000' || p_owner)::uuid;
$$;
create function t.signals(p_user text) returns text[] language sql as $$
  select coalesce(array_agg(kind::text order by kind), '{}') from public.behaviour_signals
  where user_id = ('00000000-0000-0000-0000-0000000000' || p_user)::uuid;
$$;
create function t.signal(p_user text, p_kind text) returns public.behaviour_signals language sql as $$
  select * from public.behaviour_signals
  where user_id = ('00000000-0000-0000-0000-0000000000' || p_user)::uuid and kind = p_kind::public.behaviour_signal_kind;
$$;

-- very many requests in a short time, with the same text as extra evidence. Her daily limit is 10
-- (app_settings), so sending all of it within an hour is the burst; 11 could never be reached.
select t.as_user('00000000-0000-0000-0000-000000000021');
select t.err('authenticated', format($q$ select public.send_connection_request(
    (select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000%s'),
    'Hello dear! I would love to share a home with you.') $q$, o))
from unnest(array['31','32','33','34','35','36','37','38','39']) o;
reset role;
select t.ok((select count(*) from public.connection_requests where requester_id = '00000000-0000-0000-0000-000000000021') = 9
  and t.signals('21') = '{}', 'nine requests in an hour are not flagged');
select t.as_user('00000000-0000-0000-0000-000000000021');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request(
    (select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000040'),
    'hello dear, i would love to share a home with you') $q$) is null, 'she sends her tenth request');
reset role;
select t.ok(t.signals('21') = '{request_burst}', 'her whole daily limit within an hour flags a burst');
select t.ok((select details->>'requests' = '10' and details->>'minutes' = '60' and status = 'open'
  and details->'same_text'->>'recipients' = '10' from t.signal('21', 'request_burst')),
  'the burst records how many requests, and that the same text went to every one of them');
update public.app_settings set daily_requests = 50;
select t.send('22', o, '', '10 minutes') from unnest(array['31','32','33','34','35','36','37','38','39','40']) o;
select t.ok(t.signals('22') = '{}', 'with a higher daily limit, ten requests in an hour are not flagged');
select t.send('22', '41');
select t.ok(t.signals('22') = '{request_burst}', 'with a higher daily limit, the eleventh request within an hour flags a burst');
update public.app_settings set daily_requests = 10;
delete from public.behaviour_signals where user_id = '00000000-0000-0000-0000-000000000022';
delete from public.connection_requests where requester_id = '00000000-0000-0000-0000-000000000022';
select t.ok(not public.is_request_restricted('00000000-0000-0000-0000-000000000021'), 'an open signal does not limit her');

-- the same text alone is not a signal
select t.send('22', o, 'Hello dear! I would love to share a home with you.', (i || ' hours')::interval)
from unnest(array['35','36','37','38']) with ordinality as x(o, i);
select t.ok(t.signals('22') = '{}', 'the same text to four women is not a signal on its own');

-- a new account mass-sending right away
select t.send('25', o, '', '10 minutes') from unnest(array['31','32']) o;
select t.ok(t.signals('25') = '{}', 'two requests from a new account are not flagged');
select t.send('25', '33');
select t.ok(t.signals('25') = '{new_account_burst}', 'a two-hour-old account sending three requests within an hour is flagged');
select t.ok((select details->>'requests' = '3' and (details->>'account_hours')::int = 2 and not details ? 'same_text'
  from t.signal('25', 'new_account_burst')), 'the signal records the requests and the account age');
select t.send('23', o, '', '5 minutes') from unnest(array['31','32','33']) o;
select t.ok(t.signals('23') = '{}', 'the same pace from an older account is not flagged');

-- contact details the filter blocked
select t.as_user('00000000-0000-0000-0000-000000000023');
select t.ok(t.err('authenticated', $q$ select public.record_blocked_request_message('Looking forward to meeting you') $q$) is null
  and t.err('authenticated', $q$ select public.record_blocked_request_message('call me 050 123 45 67') $q$) is null
  and t.err('authenticated', $q$ select public.record_blocked_request_message('my telegram is anna') $q$) is null,
  'a member records blocked messages');
reset role;
select t.ok((select count(*) from public.blocked_request_messages where user_id = '00000000-0000-0000-0000-000000000023') = 2,
  'only messages the filter really blocks count');
select t.ok(t.signals('23') = '{}', 'two blocked messages are not flagged');
select t.as_user('00000000-0000-0000-0000-000000000023');
select t.err('authenticated', $q$ select public.record_blocked_request_message('write to anna.k@gmail.com') $q$);
reset role;
select t.ok((select details->>'attempts' = '3' and details->>'message' = 'write to anna.k@gmail.com'
  from t.signal('23', 'contact_attempt')), 'a third blocked message in a day flags contact attempts');
select t.ok(t.signals('23') = '{contact_attempt}', 'an email address is not a link');
select t.ok(t.err('anon', $q$ select public.record_blocked_request_message('call me 0501234567') $q$) like '%permission denied%',
  'guests cannot record blocked messages');
select t.as_user('00000000-0000-0000-0000-000000000023');
select t.ok(t.err('authenticated', $q$ select count(*) from public.blocked_request_messages $q$) like '%permission denied%',
  'members cannot read blocked messages');

-- links
select t.as_user('00000000-0000-0000-0000-000000000024');
select t.err('authenticated', $q$ select public.record_blocked_request_message('photos at https://example.com/flat') $q$);
reset role;
select t.ok((select details->>'source' = 'request' and details->>'message' = 'photos at https://example.com/flat'
  from t.signal('24', 'link_in_text')), 'a link in a request flags at once');
insert into public.listings (owner_id, status, title, about, country_code, city)
values ('00000000-0000-0000-0000-000000000026', 'active', 'Room near the park', 'More photos on www.myflat.pl', 'PL', 'Kraków');
select t.ok((select details->>'source' = 'listing' and details->>'message' like 'Room near the park · More photos%'
  from t.signal('26', 'link_in_text')), 'a link in a listing flags its owner');
select t.ok(t.signals('31') = '{}', 'a listing without a link is not flagged');

-- reports from different members
insert into public.reports (reporter_id, reported_id, reason)
values ('00000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000022', 'scam'),
       ('00000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000022', 'harassment');
select t.ok(t.signals('22') = '{}', 'reports from one member are not flagged');
insert into public.reports (reporter_id, reported_id, reason)
values ('00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000022', 'scam');
select t.ok((select details->>'reporters' = '2' from t.signal('22', 'reports')), 'reports from two members flag the account');

-- members never see the queue
select t.as_user('00000000-0000-0000-0000-000000000021');
select t.ok(t.err('authenticated', $q$ select count(*) from public.behaviour_signals $q$) like '%permission denied%',
  'members cannot see signals');
select t.ok(t.err('authenticated', $q$ select * from public.admin_signal_queue() $q$) like '%not_admin%',
  'members cannot read the signal queue');
reset role;

-- moderator queue and decisions
create temp table sigs as select id, user_id, kind from public.behaviour_signals
where right(user_id::text, 2) between '21' and '42';
grant select on sigs to authenticated;
create temp table seen_signals (id uuid, cursor_created_at text);
grant all on seen_signals to authenticated;
select t.as_user('00000000-0000-0000-0000-000000000010');
set role authenticated;
select t.ok((select array_agg(kind::text order by created_at) from public.admin_signal_queue()
    where right(user_id::text, 2) between '21' and '42')
  = '{request_burst,new_account_burst,contact_attempt,link_in_text,link_in_text,reports}', 'the queue lists open signals oldest first');
select t.ok((select open_reports = 3 and display_name = 'Member 22' from public.admin_signal_queue()
  where kind = 'reports'), 'the queue shows the account and her open reports');
insert into seen_signals select id, cursor_created_at from public.admin_signal_queue() where kind = 'request_burst';
select t.ok((select id from public.admin_signal_queue((select cursor_created_at::timestamptz from seen_signals),
    (select id from seen_signals), 1)) = (select id from sigs where kind = 'new_account_burst'), 'the queue pages with a cursor');
reset role;

-- an open signal does not limit her; a confirmed one does
select t.as_user('00000000-0000-0000-0000-000000000022');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request(
    (select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000033'), '') $q$) is null,
  'an account with an open signal still sends requests');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal((select id from sigs where kind = 'reports'), true,
  'scam reports') $q$) like '%not_admin%', 'members cannot decide signals');
select t.as_user('00000000-0000-0000-0000-000000000010');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal((select id from sigs where kind = 'reports'), true, '') $q$)
  like '%reason_required%', 'a decision needs a reason');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal((select id from sigs where kind = 'reports'), true,
  'asked two women for money') $q$) is null, 'a moderator confirms a signal');
select t.ok(public.is_request_restricted('00000000-0000-0000-0000-000000000022'), 'a confirmed signal limits her');
select t.as_user('00000000-0000-0000-0000-000000000022');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request(
    (select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000034'), '') $q$) like '%rate_limited%',
  'a confirmed signal lowers her daily limit');
select t.as_user('00000000-0000-0000-0000-000000000010');
update public.behaviour_signals set decided_at = now() - interval '31 days'
where user_id = '00000000-0000-0000-0000-000000000022' and kind = 'reports';
select t.ok(not public.is_request_restricted('00000000-0000-0000-0000-000000000022'), 'the limit ends 30 days after confirming');

select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal((select id from sigs where kind = 'contact_attempt'), false,
  'she did not know the rule yet') $q$) is null, 'a moderator clears a signal');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal((select id from sigs where kind = 'contact_attempt'), true,
  'changed my mind') $q$) like '%signal_not_open%', 'a decided signal cannot be decided again');
select t.as_user('00000000-0000-0000-0000-000000000023');
select t.err('authenticated', $q$ select public.record_blocked_request_message('call me 0501234567') $q$);
reset role;
select t.ok(not exists (select 1 from public.behaviour_signals where user_id = '00000000-0000-0000-0000-000000000023' and status = 'open'),
  'attempts a moderator already cleared do not count again');
select t.as_user('00000000-0000-0000-0000-000000000010');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal((select id from sigs where kind = 'link_in_text'
  and user_id = '00000000-0000-0000-0000-000000000024'), true, 'sends people to an outside site') $q$) is null
  and t.err('authenticated', $q$ select public.admin_decide_signal((select id from sigs where kind = 'request_burst'), true,
  'mass-sending') $q$) is null, 'a moderator confirms a link and a burst');
reset role;
select t.ok((select bool_and(not (details::text like '%example.com%' or details::text like '%share a home%'))
    and bool_or(details->'signal'->>'same_text_recipients' = '10')
  from public.moderation_log where action = 'confirm_signal'), 'the audit log keeps counts, never the text');

select t.ok((select count(*) from public.moderation_log where action in ('confirm_signal', 'clear_signal')
  and target_user_id in ('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000023')) = 2
  and (select count(*) from public.moderation_log where action = 'confirm_signal') = 3,
  'signal decisions are in the audit log');
insert into public.behaviour_signals (user_id, kind) values ('00000000-0000-0000-0000-000000000010', 'request_burst');
insert into sigs select id, user_id, kind from public.behaviour_signals where user_id = '00000000-0000-0000-0000-000000000010';
select t.as_user('00000000-0000-0000-0000-000000000010');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal(
    (select id from sigs where user_id = '00000000-0000-0000-0000-000000000010'), false, 'not me') $q$)
  like '%self_moderation%', 'a moderator cannot decide her own signal');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_signal(gen_random_uuid(), false, 'nothing') $q$)
  like '%signal_not_found%', 'an unknown signal is reported');
reset role;
delete from public.behaviour_signals where user_id = '00000000-0000-0000-0000-000000000010';
select t.ok(not exists (select 1 from public.profiles where right(id::text, 2) between '21' and '42' and is_suspended),
  'signals never suspend anyone');

reset role;
