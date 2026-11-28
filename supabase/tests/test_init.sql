-- Behaviour tests for the initial migration. Run with scripts/test-db.sh.
-- Each check raises an exception on failure, which stops psql (ON_ERROR_STOP).
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on

create schema t;
create function t.as_user(p uuid) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false) $$;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok - %', label;
end $$;
-- Runs `sql` as `role` and returns the error message, or null when it succeeds.
create function t.err(p_role text, sql text) returns text language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  execute sql;
  reset role;
  return null;
exception when others then
  reset role;
  return sqlerrm;
end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- Fixed ids
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-00000000000a', now() - interval '30 days'), -- alice: listing owner
  ('00000000-0000-0000-0000-00000000000b', now()),                      -- bella: new requester
  ('00000000-0000-0000-0000-00000000000c', now()),                      -- carol: unverified
  ('00000000-0000-0000-0000-00000000000d', now() - interval '30 days'), -- max: attacker who passed liveness
  ('00000000-0000-0000-0000-000000000001', now() - interval '30 days'),
  ('00000000-0000-0000-0000-000000000002', now() - interval '30 days'),
  ('00000000-0000-0000-0000-000000000003', now() - interval '30 days');

select t.ok((select count(*) from public.profiles) = 7, 'profile row created for every auth user');

update public.profiles set verification_status = 'verified', display_name = 'User ' || right(id::text, 1),
  age_band = '35_44', photo_path = id || '/face.jpg', languages = '{uk,en}'
where id <> '00000000-0000-0000-0000-00000000000c';
-- carol has neither a selfie check nor a profile photo.
update public.profiles set created_at = u.created_at from auth.users u where u.id = profiles.id;

-- Listings of the extra owners (inserted as service role, i.e. this superuser session)
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count)
select id, 'active', 'Listing ' || right(id::text, 1), 'PL', 'Warszawa', 52.2297, 21.0122, true, 1
from public.profiles where id::text like '00000000-0000-0000-0000-00000000000_' and right(id::text, 1) in ('1','2','3');

-- ---------------------------------------------------------------- alice
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(t.err('authenticated', $q$
  insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng,
    target_country_code, target_city, has_children, children_count, children_age_bands, pets, smoking)
  values ('00000000-0000-0000-0000-00000000000a', 'active', 'Шукаю жінку для бостонського шлюбу',
    'IT', 'Roma', 41.902782, 12.496366, 'IT', 'Roma', true, 1, '{0_3}', '{}', 'no')
$q$) is null, 'verified owner can publish a listing');

select t.ok(
  (select approx_lat <> 41.902782 and abs(approx_lat - 41.902782) < 0.05 from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'),
  'listing coordinates are snapped and offset, never stored exactly');

select t.ok(t.err('authenticated', $q$
  update public.listings set city = 'Roma' where owner_id = '00000000-0000-0000-0000-00000000000a'
$q$) is null and (select approx_lat from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a')
  = (select public.obfuscate_coordinate(41.902782, hashtext(id::text)) from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'),
  're-saving a listing does not move its obfuscated point');

select t.ok(t.err('authenticated', $q$
  update public.listings set status = 'hidden' where owner_id = '00000000-0000-0000-0000-00000000000a'
$q$) like '%listing_status_forbidden%', 'owners cannot set moderation-only status');

select t.ok(t.err('authenticated', $q$
  update public.profiles set verification_status = 'verified' where id = '00000000-0000-0000-0000-00000000000a'
$q$) like '%permission denied%', 'users cannot change their verification status');

select t.ok(t.err('authenticated', $q$
  insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-00000000000a', 100, 'admin_adjustment')
$q$) like '%permission denied%', 'users cannot mint credits');

-- ---------------------------------------------------------------- carol (unverified)
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok(t.err('authenticated', $q$
  insert into public.listings (owner_id, status, title, country_code, city)
  values ('00000000-0000-0000-0000-00000000000c', 'active', 'Fake listing', 'UA', 'Kyiv')
$q$) like '%verification_required%', 'unverified account cannot publish');
select t.ok(t.err('authenticated', $q$
  insert into public.listings (owner_id, status, title, country_code, city)
  values ('00000000-0000-0000-0000-00000000000c', 'draft', 'Draft listing', 'UA', 'Kyiv')
$q$) is null, 'unverified account can prepare a draft');

create temp table seen (n int);
grant all on seen to anon, authenticated, service_role;
select t.err('authenticated', 'insert into seen select count(*) from public.listings');
select t.ok((select n from seen) = 1, 'unverified account sees only her own listing directly');
truncate seen;

select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings()
  where photo_paths is null and approx_lat is null $q$);
select t.ok((select n from seen) = 4, 'unverified account gets the showcase without photos or coordinates');
truncate seen;

select t.ok(t.err('authenticated', $q$
  insert into storage.objects (bucket_id, name) values ('listing-photos', '00000000-0000-0000-0000-00000000000a/x.jpg')
$q$) like '%row-level security%', 'cannot upload into another user''s folder');

-- ---------------------------------------------------------------- guest
select t.as_user(null);
select t.err('anon', $q$ insert into seen select count(*) from public.search_listings(p_country => 'it')
  where photo_paths is null and approx_lat is null and city = 'Roma' $q$);
select t.ok((select n from seen) = 1, 'guests can browse the showcase, filtered by country');
truncate seen;
select t.ok(t.err('anon', 'select * from public.listings') like '%permission denied%', 'guests cannot read the listings table');
select t.ok(t.err('anon', 'select * from public.profiles') like '%permission denied%', 'guests cannot read profiles');
select t.err('anon', $q$ insert into seen select count(*) from public.search_listings(p_lat => 52.23, p_lng => 21.01, p_radius_km => 1) $q$);
select t.ok((select n from seen) = 3, 'radius is at least 10 km');
truncate seen;
select t.err('anon', $q$ insert into seen select count(*) from public.search_listings(p_limit => 1000) $q$);
select t.ok((select n from seen) <= 30, 'page size is capped');
truncate seen;

-- ---------------------------------------------------------------- bella (verified, new account)
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings()
  where photo_paths is not null and approx_lat is not null $q$);
select t.ok((select n from seen) = 4, 'verified members see photos and approximate coordinates');
truncate seen;

select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'),
    'Напишіть мені в телеграм')
$q$) like '%contact_info_not_allowed%', 'messages with messenger names are rejected');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'),
    'мій номер +38 (067) 123-45-67')
$q$) like '%contact_info_not_allowed%', 'messages with phone numbers are rejected');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'),
    'Привіт! Мені дуже відгукується ваш текст, у мене теж є донька 2 років.')
$q$) is null, 'a clean request is sent');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'), 'ще раз')
$q$) like '%request_exists%', 'no duplicate open requests');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000001'), 'Привіт')
$q$) is null, 'second request');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000002'), 'Привіт')
$q$) is null, 'third request');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000003'), 'Привіт')
$q$) like '%rate_limited%', 'new accounts are limited to 3 requests a day');
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-00000000000b' limit 1), true)
$q$) like '%request_not_found%', 'requesters cannot accept their own requests');
select t.ok(t.err('authenticated', $q$
  update public.connection_requests set status = 'accepted'
$q$) like '%permission denied%', 'request state cannot be edited directly');

-- ---------------------------------------------------------------- owner 1 accepts, sets availability, bella books
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.err('authenticated', $q$ insert into seen select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000b' $q$);
select t.ok((select n from seen) = 1, 'owner sees the profile of whoever sent her a request');
truncate seen;
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests where owner_id = auth.uid()), true)
$q$) is null, 'owner accepts');
select t.ok(t.err('authenticated', $q$
  insert into public.availability_slots (owner_id, starts_at, ends_at)
  values (auth.uid(), date_trunc('day', now()) + interval '2 days 10 hours', date_trunc('day', now()) + interval '2 days 12 hours')
$q$) is null, 'owner adds availability');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'),
    date_trunc('day', now()) + interval '2 days 13 hours')
$q$) like '%slot_unavailable%', 'cannot book outside availability');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'),
    date_trunc('day', now()) + interval '2 days 10 hours 30 minutes')
$q$) is null, 'books a meeting inside availability');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'),
    date_trunc('day', now()) + interval '2 days 11 hours')
$q$) like '%meeting_exists%', 'one scheduled meeting per request');
select t.ok(t.err('authenticated', 'select video_room_name from public.meetings') like '%permission denied%',
  'video room names are not readable by clients');

-- ---------------------------------------------------------------- paid requests and refunds
reset role;
update public.app_settings set paid_requests_enabled = true;
insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-00000000000d', 2, 'purchase');

select t.as_user('00000000-0000-0000-0000-00000000000d');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'), 'Hello')
$q$) is null, 'paid request spends a credit');
select t.err('authenticated', 'insert into seen select public.my_credit_balance()');
select t.ok((select n from seen) = 1, 'balance after spending is 1');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.connection_requests $q$);
select t.ok((select n from seen) = 1, 'a user sees only her own requests');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000b' $q$);
select t.ok((select n from seen) = 0, 'strangers cannot read each other''s profiles');
truncate seen;

select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests
    where requester_id = '00000000-0000-0000-0000-00000000000d'), false)
$q$) is null, 'owner declines');
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000d') = 2, 'declined request refunds the credit');

-- ---------------------------------------------------------------- report: "this is a man"
select t.as_user('00000000-0000-0000-0000-00000000000d');
select t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000002'), 'Hi')
$q$);
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.ok(t.err('authenticated', $q$
  insert into public.reports (reporter_id, reported_id, reason, details)
  values (auth.uid(), '00000000-0000-0000-0000-00000000000d', 'is_man', 'Чоловік на відеодзвінку')
$q$) is null, 'woman reports a man');
select t.ok((select is_suspended from public.profiles where id = '00000000-0000-0000-0000-00000000000d'),
  'a report from someone who interacted suspends the account at once');
select t.ok((select status = 'declined' from public.connection_requests
  where requester_id = '00000000-0000-0000-0000-00000000000d' and owner_id = '00000000-0000-0000-0000-000000000002'),
  'reporting blocks and closes open requests');
select t.ok((select snapshot ->> 'display_name' = 'User d' from public.reports limit 1), 'report keeps a snapshot');

select t.as_user('00000000-0000-0000-0000-00000000000d');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000003'), 'Hi')
$q$) like '%verification_required%', 'suspended accounts cannot send requests');
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings() where photo_paths is not null $q$);
select t.ok((select n from seen) = 0, 'suspended accounts lose access to photos');
truncate seen;

-- A single stranger's report does not suspend an honest woman.
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.err('authenticated', $q$
  insert into public.reports (reporter_id, reported_id, reason) values (auth.uid(), '00000000-0000-0000-0000-00000000000a', 'is_man')
$q$);
select t.ok(not (select is_suspended from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  'one report from a stranger does not suspend');

select t.ok(t.err('authenticated', 'select public.expire_stale_requests()') like '%permission denied%',
  'clients cannot run the expiry job');
select t.ok(t.err('authenticated', $q$ select public.credit_balance('00000000-0000-0000-0000-00000000000a') $q$) like '%permission denied%',
  'clients cannot read other users'' balances');
reset role;
select t.ok(public.expire_stale_requests() = 0, 'expiry job runs');
select t.ok(public.contains_contact_info('пиши на anna.k@gmail.com'), 'filter: email');
select t.ok(public.contains_contact_info('insta: anna_k'), 'filter: insta');
select t.ok(public.contains_contact_info('мій тг anna'), 'filter: тг');
select t.ok(public.contains_contact_info('@anna_kyiv'), 'filter: handle');
select t.ok(not public.contains_contact_info('У мене двоє дітей, 4 і 7 років, і кіт.'), 'filter: no false positive on ordinary text');
select t.ok(not public.contains_contact_info('Працюю в стартапі, люблю театр.'), 'filter: no false positive on "стартапі"');
-- ---------------------------------------------------------------- my_account
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select 1 from public.my_account() a
  where a ->> 'age_band' = '35_44' and a -> 'languages' = '["uk", "en"]'::jsonb and (a ->> 'trusted')::boolean $q$);
select t.ok((select count(*) from seen) = 1, 'my_account returns age band, languages and trust');
truncate seen;

-- ---------------------------------------------------------------- free times, overlaps, completion
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select count(*) from public.bookable_starts(
  (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001')) $q$);
select t.ok((select n from seen) = 0, 'times overlapping a scheduled meeting are not offered');
truncate seen;

select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(t.err('authenticated', $q$
  insert into public.availability_slots (owner_id, starts_at, ends_at)
  values (auth.uid(), date_trunc('day', now()) + interval '2 days 11 hours', date_trunc('day', now()) + interval '2 days 13 hours')
$q$) like '%slot_overlaps%', 'overlapping free-time slots are rejected');
select t.ok(t.err('authenticated', $q$
  insert into public.availability_slots (owner_id, starts_at, ends_at)
  values (auth.uid(), date_trunc('day', now()) + interval '3 days 10 hours', date_trunc('day', now()) + interval '3 days 12 hours')
$q$) is null, 'a separate slot is accepted');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select count(*) from public.bookable_starts(
  (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001')) $q$);
select t.ok((select n from seen) = 3, 'a free 2-hour slot offers three 60-minute starts');
truncate seen;

select t.as_user('00000000-0000-0000-0000-000000000002');
select t.ok(t.err('authenticated', $q$ select * from public.bookable_starts(
  (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001'
     and requester_id = '00000000-0000-0000-0000-00000000000b')) $q$) like '%request_not_found%',
  'only the requester can list bookable times');

select t.ok(t.err('authenticated', 'select public.complete_past_meetings()') like '%permission denied%',
  'clients cannot run the completion job');
reset role;
update public.meetings set starts_at = now() - interval '13 hours', ends_at = now() - interval '12 hours'
where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled';
select t.ok(public.complete_past_meetings() = 1, 'meetings older than 12 hours are completed');

-- After the pair has met, each further meeting costs the booker a credit (when credits are on).
update public.app_settings set paid_requests_enabled = true;
delete from public.credit_ledger where user_id = '00000000-0000-0000-0000-00000000000b';
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select public.meeting_price((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b')) $q$);
select t.ok((select n from seen) = 1, 'the price shows 1 credit once the pair has met');
truncate seen;
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours')
$q$) like '%insufficient_credits%', 'after a meeting took place, another one needs a credit');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours', 15)
$q$) is not null, 'the client cannot choose the length of the reserved window');
reset role;
insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-00000000000b', 1, 'purchase');
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours')
$q$) is null, 'with a credit the pair can meet again');
reset role;
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 0, 'the second meeting spent the credit');
select t.ok((select ends_at - starts_at from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled') = interval '60 minutes',
  'the database reserves 60 minutes');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$ select public.cancel_meeting((select id from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled')) $q$) is null, 'a meeting can be cancelled before the start');
reset role;
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 1, 'cancelling a paid meeting before the start refunds it');
update public.meetings set status = 'scheduled' where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'cancelled' and starts_at > now();
update public.meetings set status = 'cancelled' where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled';
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 1, 'the refund happens only once');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours')
$q$) is null, 'the refunded credit books the next meeting');
reset role;
update public.meetings set starts_at = now() - interval '1 hour', ends_at = now() where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled';
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$ select public.cancel_meeting((select id from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled')) $q$) like '%meeting_started%',
  'a started meeting cannot be cancelled, so it always counts as met');

-- A suspension (through the trigger) ends everything: meetings, requests; the other woman is refunded.
reset role;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-000000000001';
select t.ok((select count(*) from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled') = 0,
  'suspending the owner cancels the meeting');
select t.ok(public.credit_balance('00000000-0000-0000-0000-00000000000b') = 1, 'and refunds the requester even after the start');
select t.ok((select status from public.connection_requests where id = (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b')) = 'declined', 'and declines requests to her listing');
select t.ok(not public.can_meet('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'), 'a suspended account cannot meet');
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '4 days 10 hours')
$q$) is not null, 'nobody can book with a suspended owner');
reset role;
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-000000000001';
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-00000000000b';
select t.ok(not public.can_meet('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'), 'a suspended requester cannot meet either');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-00000000000b';
update public.app_settings set paid_requests_enabled = false;

-- Test fixture: reopen the request so later sections have a scheduled meeting to work with.
update public.connection_requests set status = 'accepted' where id = (select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b');
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-000000000001' and requester_id = '00000000-0000-0000-0000-00000000000b'), date_trunc('day', now()) + interval '3 days 10 hours')
$q$) is null, 'after the suspension is lifted and the request reopened, the pair can book again');
reset role;

-- Pausing a listing ends its requests: declined, senders refunded, meetings cancelled.
reset role;
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  select l.id, l.owner_id, '00000000-0000-0000-0000-00000000000d', ''
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-00000000000a';
create temp table pause_req as
  select r.id, r.requester_id from public.connection_requests r
  join public.listings l on l.id = r.listing_id
  where l.status = 'active' and r.status in ('pending', 'accepted') and r.requester_id <> '00000000-0000-0000-0000-00000000000b'
  limit 1;
select t.ok((select count(*) from pause_req) = 1, 'a listing with an open request to pause');
insert into public.credit_ledger (user_id, delta, reason, ref_id)
  select requester_id, -1, 'request_sent', id from pause_req;
create temp table pause_bal as select public.credit_balance((select requester_id from pause_req)) as before;
update public.listings set status = 'paused'
  where id = (select listing_id from public.connection_requests where id = (select id from pause_req));
select t.ok((select status from public.connection_requests where id = (select id from pause_req)) = 'declined',
  'pausing a listing declines its open requests');
select t.ok(public.credit_balance((select requester_id from pause_req)) = (select before from pause_bal) + 1,
  'and refunds the senders');
update public.listings set status = 'active'
  where id = (select listing_id from public.connection_requests where id = (select id from pause_req));

-- ---------------------------------------------------------------- selfie check switch
-- Launch phase (default): a profile photo is enough. With the switch on, only verified members count.
reset role;
update public.profiles set verification_status = 'unverified', is_suspended = false
where id = '00000000-0000-0000-0000-000000000001';
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000001'), 'without the selfie check a profile photo is enough');
select t.ok(not public.is_trusted('00000000-0000-0000-0000-00000000000c'), 'without the selfie check a profile photo is still required');
update public.app_settings set selfie_verification_required = true;
select t.ok(not public.is_trusted('00000000-0000-0000-0000-000000000001'), 'with the selfie check on, a photo alone is not enough');
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000002'), 'with the selfie check on, verified members stay trusted');
update public.app_settings set selfie_verification_required = false;
-- ---------------------------------------------------------------- joining a video meeting
reset role;
create temp table jm as
  select id from public.meetings where requester_id = '00000000-0000-0000-0000-00000000000b' and status = 'scheduled';
grant select on jm to authenticated, service_role;
select t.ok((select count(*) from jm) = 1, 'one scheduled meeting to join');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('authenticated', $q$ select * from public.meeting_for_join((select id from jm), auth.uid()) $q$)
  like '%permission denied%', 'clients cannot call meeting_for_join directly');

select t.ok(t.err('service_role', $q$ select * from public.meeting_for_join((select id from jm), '00000000-0000-0000-0000-00000000000b') $q$)
  like '%too_early%', 'the room does not open days before the start');

reset role;
update public.meetings set starts_at = now() + interval '5 minutes', ends_at = now() + interval '35 minutes' where id = (select id from jm);
select t.err('service_role', $q$ insert into seen select length(room_name) from public.meeting_for_join((select id from jm), '00000000-0000-0000-0000-00000000000b') $q$);
select t.ok((select n from seen) = 35, 'a participant gets a random room name 10 minutes before the start');
truncate seen;
select t.ok((select video_room_name from public.meetings where id = (select id from jm)) like 'bh-%', 'the room name is stored');
select t.ok(t.err('service_role', $q$
  do $d$ begin
    if (select room_name from public.meeting_for_join((select id from jm), '00000000-0000-0000-0000-000000000001'))
       is distinct from (select video_room_name from public.meetings where id = (select id from jm)) then
      raise exception 'different room';
    end if;
  end $d$ $q$) is null, 'the other participant joins the same room');
select t.ok(t.err('service_role', $q$ select * from public.meeting_for_join((select id from jm), '00000000-0000-0000-0000-000000000002') $q$)
  like '%meeting_not_found%', 'strangers cannot join');

update public.meetings set starts_at = now() - interval '13 hours', ends_at = now() - interval '12 hours 30 minutes' where id = (select id from jm);
select t.ok(t.err('service_role', $q$ select * from public.meeting_for_join((select id from jm), '00000000-0000-0000-0000-00000000000b') $q$)
  like '%meeting_over%', 'the room cannot be joined 12 hours after the start');

update public.meetings set starts_at = now(), ends_at = now() + interval '30 minutes' where id = (select id from jm);
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
select t.ok(t.err('service_role', $q$ select * from public.meeting_for_join((select id from jm), '00000000-0000-0000-0000-00000000000b') $q$)
  like '%meeting_not_active%', 'a block closes the meeting room');

reset role;
select t.ok((select status from public.meetings where id = (select id from jm)) = 'cancelled', 'the block cancelled the meeting');
select t.ok(exists (select 1 from public.video_room_closures v join public.meetings m on m.video_room_name = v.room_name
  where m.id = (select id from jm) and v.closed_at is null), 'and queued its video room for closing');
select t.ok(t.err('authenticated', $q$ select * from public.video_room_closures $q$) like '%permission denied%',
  'clients cannot read the closure queue');

insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, status, video_room_name)
  select request_id, owner_id, requester_id, now() + interval '1 day', now() + interval '1 day 1 hour', 'scheduled', 'bh-suspension-test'
  from public.meetings where id = (select id from jm);
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-00000000000b';
select t.ok((select status from public.meetings where video_room_name = 'bh-suspension-test') = 'cancelled',
  'a suspension cancels her scheduled meetings');
select t.ok(exists (select 1 from public.video_room_closures where room_name = 'bh-suspension-test'),
  'and closes their rooms');
select t.ok(not exists (select 1 from public.connection_requests
  where requester_id = '00000000-0000-0000-0000-00000000000b' and status in ('pending', 'accepted')),
  'a suspension withdraws the requests she sent');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-00000000000b';

select t.ok(public.stale_room_closures() = 0, 'freshly queued rooms are not stale');
update public.video_room_closures set queued_at = now() - interval '10 minutes';
select t.ok(public.stale_room_closures() >= 2, 'rooms left open for 5 minutes show up in the health signal');
select t.ok(t.err('authenticated', 'select public.stale_room_closures()') like '%permission denied%',
  'clients cannot read the health signal');
update public.video_room_closures set closed_at = now();

insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, status, video_room_name)
  select request_id, owner_id, requester_id, now() + interval '2 days', now() + interval '2 days 1 hour', 'scheduled', 'bh-delete-test'
  from public.meetings where id = (select id from jm);
delete from public.meetings where video_room_name = 'bh-delete-test';
select t.ok(exists (select 1 from public.video_room_closures where room_name = 'bh-delete-test' and closed_at is null),
  'a deleted scheduled meeting (account deletion) closes its room too');

-- ---------------------------------------------------------------- map of listings
reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000000e1', now() - interval '30 days'), -- mia: map viewer
  ('00000000-0000-0000-0000-0000000000e2', now() - interval '30 days'), -- Lisboa
  ('00000000-0000-0000-0000-0000000000e3', now() - interval '30 days'), -- Porto, smokes
  ('00000000-0000-0000-0000-0000000000e4', now() - interval '30 days'); -- Fiji, near the antimeridian
update public.profiles set verification_status = 'verified', display_name = 'Map ' || right(id::text, 1),
  age_band = '25_34', photo_path = id || '/face.jpg', languages = '{pt}'
where id::text like '00000000-0000-0000-0000-0000000000e_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count, smoking, photo_paths)
values
  ('00000000-0000-0000-0000-0000000000e1', 'active', 'Mia', 'PT', 'Lisboa', 38.7223, -9.1393, false, 0, 'no', '{}'),
  ('00000000-0000-0000-0000-0000000000e2', 'active', 'Lisboa home', 'PT', 'Lisboa', 38.7223, -9.1393, true, 1, 'no', '{e2/a.jpg}'),
  ('00000000-0000-0000-0000-0000000000e3', 'active', 'Porto home', 'PT', 'Porto', 41.1579, -8.6291, false, 0, 'yes', '{}'),
  ('00000000-0000-0000-0000-0000000000e4', 'active', 'Fiji home', 'FJ', 'Taveuni', -16.85, 179.9, false, 0, 'no', '{}');
create temp table map_ids (title text);
grant all on map_ids to authenticated;
-- Listing ids by title, readable whatever RLS would show the viewer.
create temp table map_lid as select id, title from public.listings where owner_id::text like '00000000-0000-0000-0000-0000000000e_';
grant select on map_lid to authenticated;

select t.as_user(null);
select t.ok(t.err('anon', $q$ select * from public.map_listings(30, -10, 45, 0) $q$) like '%permission denied%',
  'guests cannot load map points');
select t.ok(t.err('anon', $q$ select * from public.map_listing_cards(array[gen_random_uuid()]) $q$) like '%permission denied%',
  'guests cannot load map cards');
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(30, -10, 45, 0) $q$) like '%verification_required%',
  'accounts that are not trusted yet cannot load map points');
select t.ok(t.err('authenticated', $q$ select * from public.map_listing_cards(array[gen_random_uuid()]) $q$) like '%verification_required%',
  'accounts that are not trusted yet cannot load map cards');

select t.as_user('00000000-0000-0000-0000-0000000000e1');
select t.ok(t.err('authenticated', $q$ select * from public.visible_listings(null) $q$) like '%permission denied%',
  'clients cannot call the shared visibility rule directly');
select t.ok(t.err('authenticated', $q$ select public.spend_map_budget('00000000-0000-0000-0000-0000000000e1', 'card', '{}', 0) $q$)
  like '%permission denied%', 'clients cannot touch the map budget');
select t.ok(t.err('authenticated', $q$ select * from public.map_views $q$) like '%permission denied%',
  'clients cannot read who saw which listing');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(45, -10, 30, 0) $q$) like '%invalid_bounds%',
  'a box with south above north is rejected');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(30, -200, 45, 0) $q$) like '%invalid_bounds%',
  'longitudes outside -180..180 are rejected');

select t.err('authenticated', $q$ insert into map_ids select l.title from public.map_listings(36, -10, 43, -6) m
  join public.listings l on l.id = m.id and l.approx_lat = m.approx_lat and l.approx_lng = m.approx_lng $q$);
select t.ok((select array_agg(title order by title) from map_ids) = '{"Lisboa home","Porto home"}',
  'the map returns the stored obfuscated points inside the box, without the viewer''s own');
truncate map_ids;
select t.ok(t.err('authenticated', $q$
  do $d$ begin
    if exists (select 1 from information_schema.routines r join information_schema.parameters p using (specific_name)
      where r.routine_name = 'map_listings' and p.parameter_mode = 'OUT' and p.parameter_name not in ('id', 'approx_lat', 'approx_lng')) then
      raise exception 'map points carry more than an id and a point';
    end if;
  end $d$ $q$) is null, 'map points carry no text and no photos');
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(38.7223, -9.1393, 38.7223, -9.1393) m
  join public.listings l using (id) where l.title = 'Lisboa home' $q$);
select t.ok((select n from seen) = 1, 'a point-sized box is widened to 10 km');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(-20, 179.5, -14, -179.5) m
  join public.listings l using (id) where l.title = 'Fiji home' $q$);
select t.ok((select n from seen) = 1, 'a box across the antimeridian works');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(36, -10, 43, -6, p_no_smoking => true) $q$);
select t.ok((select n from seen) = 1, 'the map applies the search filters');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(36, -10, 43, -6,
  p_lat => 38.7223, p_lng => -9.1393, p_radius_km => 1) $q$);
select t.ok((select n from seen) = 1, 'the map radius is at least 10 km');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(-90, -180, 90, 180, p_limit => 1000) $q$);
select t.ok((select n from seen) between 1 and 200, 'one call returns at most 200 points');
truncate seen;

select t.err('authenticated', $q$ insert into map_ids select title || '|' || distance_band || '|' || array_to_string(photo_paths, ',')
  from public.map_listing_cards((select array_agg(id) from map_lid where title in ('Lisboa home', 'Mia')),
    p_lat => 38.7223, p_lng => -9.1393) $q$);
select t.ok((select array_agg(title) from map_ids) = '{"Lisboa home|lt_10|e2/a.jpg"}',
  'map cards carry photos and a distance band, never the viewer''s own listing');
truncate map_ids;
select t.ok(t.err('authenticated', $q$ select * from public.map_listing_cards(array_fill(gen_random_uuid(), array[21])) $q$)
  like '%invalid_ids%', 'at most 20 cards per call');

-- The map must never show a listing that search would hide: both read visible_listings.
select t.ok(t.err('authenticated', $q$
  do $d$
  declare f record;
  begin
    for f in select * from (values
      (null::text, null::boolean, null::boolean, null::boolean, null::text[]),
      ('pt', null, null, null, null),
      (null, true, null, null, null),
      (null, null, true, true, null),
      (null, null, null, null, '{uk}'::text[])
    ) v(country, has_children, no_pets, no_smoking, languages) loop
      if exists (
        (select id from public.map_listings(-90, -180, 90, 180, p_country => f.country, p_has_children => f.has_children,
           p_no_pets => f.no_pets, p_no_smoking => f.no_smoking, p_languages => f.languages)
         except
         select id from public.search_listings(p_country => f.country, p_has_children => f.has_children,
           p_no_pets => f.no_pets, p_no_smoking => f.no_smoking, p_languages => f.languages, p_limit => 30)
         where approx_lat is not null)
        union all
        (select id from public.search_listings(p_country => f.country, p_has_children => f.has_children,
           p_no_pets => f.no_pets, p_no_smoking => f.no_smoking, p_languages => f.languages, p_limit => 30)
         where approx_lat is not null
         except
         select id from public.map_listings(-90, -180, 90, 180, p_country => f.country, p_has_children => f.has_children,
           p_no_pets => f.no_pets, p_no_smoking => f.no_smoking, p_languages => f.languages))
      ) then
        raise exception 'map and search differ for %', f;
      end if;
    end loop;
  end $d$ $q$) is null, 'map and search return the same listings for the same filters');

reset role;
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e1');
select t.as_user('00000000-0000-0000-0000-0000000000e1');
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(36, -10, 43, -6) m
  join public.listings l using (id) where l.title = 'Lisboa home' $q$);
select t.ok((select n from seen) = 0, 'a block hides the listing from the map');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listing_cards(
  (select array_agg(id) from map_lid where title = 'Lisboa home')) $q$);
select t.ok((select n from seen) = 0, 'and from the map cards');
truncate seen;
reset role;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000e3';
select t.as_user('00000000-0000-0000-0000-0000000000e1');
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(36, -10, 43, -6) $q$);
select t.ok((select n from seen) = 0, 'suspended owners disappear from the map');
truncate seen;
reset role;
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000000e3';
delete from public.blocks where blocker_id = '00000000-0000-0000-0000-0000000000e2';

-- B7: tiling the map cannot copy the base. Budgets are distinct listings per member per 24 hours.
delete from public.map_views;
update public.app_settings set map_daily_points = 3, map_daily_cards = 1;
select t.as_user('00000000-0000-0000-0000-0000000000e1');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(36, -10, 43, -6) $q$) is null
  and t.err('authenticated', $q$ select * from public.map_listings(36, -10, 43, -6) $q$) is null,
  'points seen again inside the window cost nothing');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(-20, 179.5, -14, -179.5) $q$) is null,
  'new points are allowed up to the budget');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(-90, -180, 90, 180) $q$) like '%rate_limited%',
  'a box with new points past the budget is refused');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(36, -10, 43, -6) $q$) is null,
  'areas already seen still load after the refusal');
select t.ok(t.err('authenticated', $q$ select * from public.map_listing_cards(
  (select array_agg(id) from map_lid where title = 'Lisboa home')) $q$) is null
  and t.err('authenticated', $q$ select * from public.map_listing_cards(
  (select array_agg(id) from map_lid where title = 'Lisboa home')) $q$) is null,
  'a card seen again costs nothing');
select t.ok(t.err('authenticated', $q$ select * from public.map_listing_cards(
  (select array_agg(id) from map_lid where title = 'Porto home')) $q$) like '%rate_limited%',
  'a new card past the budget is refused');
reset role;
update public.map_views set first_seen_at = now() - interval '25 hours';
select t.as_user('00000000-0000-0000-0000-0000000000e1');
select t.ok(t.err('authenticated', $q$ select * from public.map_listing_cards(
  (select array_agg(id) from map_lid where title = 'Porto home')) $q$) is null,
  'the budget refills 24 hours after the first view');
reset role;
update public.app_settings set map_daily_points = 2000, map_daily_cards = 100;
delete from public.map_views;

-- ---------------------------------------------------------------- who may send me requests (T16)
reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000000f1', now() - interval '30 days'), -- olena: owner in Kyiv
  ('00000000-0000-0000-0000-0000000000f2', now() - interval '30 days'), -- verified, lives in Kyiv
  ('00000000-0000-0000-0000-0000000000f3', now() - interval '30 days'), -- photo only, lives in Kyiv
  ('00000000-0000-0000-0000-0000000000f4', now() - interval '30 days'), -- verified, lives in Lviv
  ('00000000-0000-0000-0000-0000000000f5', now() - interval '30 days'); -- verified, no listing
update public.profiles set display_name = 'Req ' || right(id::text, 1), age_band = '35_44',
  photo_path = id || '/face.jpg', languages = '{uk}',
  verification_status = case when id = '00000000-0000-0000-0000-0000000000f3' then 'unverified' else 'verified' end::public.verification_status
where id::text like '00000000-0000-0000-0000-0000000000f_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count)
values
  ('00000000-0000-0000-0000-0000000000f1', 'active', 'Kyiv home', 'UA', 'Kyiv', 50.45, 30.52, false, 0),
  ('00000000-0000-0000-0000-0000000000f2', 'draft', 'Draft home two', 'UA', 'Kyiv', 50.43, 30.50, false, 0),
  ('00000000-0000-0000-0000-0000000000f3', 'draft', 'Draft home three', 'UA', 'Kyiv', 50.43, 30.50, false, 0),
  ('00000000-0000-0000-0000-0000000000f4', 'draft', 'Draft home four', 'UA', 'Lviv', 49.84, 24.03, false, 0);
create temp table kyiv as select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000f1';
grant select on kyiv to anon, authenticated;
create temp table rc (who text, sees_search boolean, sees_row boolean, request text);
grant all on rc to anon, authenticated;
-- Records what one member gets: Kyiv home in search, the listing row, and a request attempt.
create function t.probe(p_who text, p_try_request boolean default true) returns void language plpgsql as $$
declare row_visible boolean := false;
begin
  if current_user <> 'anon' then
    execute 'select exists (select 1 from public.listings l where l.id = (select id from kyiv))' into row_visible;
  end if;
  insert into rc values (p_who,
    exists (select 1 from public.search_listings(p_country => 'UA') s where s.id = (select id from kyiv)),
    row_visible,
    case when p_try_request then t.err(current_user::text, format(
      'select public.send_connection_request(%L, %L)', (select id from kyiv), 'Hello')) end);
end $$;
grant execute on function t.probe(text, boolean) to anon, authenticated;
create function t.seen(p_who text) returns rc language sql as $$ select * from rc where who = p_who $$;

select t.as_user('00000000-0000-0000-0000-0000000000f1');
select t.ok(t.err('authenticated', $q$ update public.listings set requests_verified_only = true
  where owner_id = '00000000-0000-0000-0000-0000000000f1' $q$) is null, 'an owner can allow requests from verified members only');
select t.ok(t.err('authenticated', $q$ update public.listings set requests_max_km = 5
  where owner_id = '00000000-0000-0000-0000-0000000000f1' $q$) like '%check%', 'the distance limit is at least 10 km');

select t.as_user(null);
select t.err('anon', $q$ select t.probe('guest', false) $q$);
select t.ok(not (t.seen('guest')).sees_search, 'guests do not see a restricted listing');
select t.as_user('00000000-0000-0000-0000-0000000000f3');
select t.err('authenticated', $q$ select t.probe('photo-only') $q$);
select t.ok(not (t.seen('photo-only')).sees_search and not (t.seen('photo-only')).sees_row,
  'a member who is not verified does not see a verified-only listing in search or in the table');
select t.ok((t.seen('photo-only')).request like '%listing_unavailable%',
  'and cannot send it a request, with the same error as for a missing listing');
select t.as_user('00000000-0000-0000-0000-0000000000f2');
select t.err('authenticated', $q$ select t.probe('verified', false) $q$);
select t.ok((t.seen('verified')).sees_search and (t.seen('verified')).sees_row, 'a verified member sees it');
truncate rc;

reset role;
update public.listings set requests_verified_only = false, requests_max_km = 50 where id = (select id from kyiv);
select t.as_user('00000000-0000-0000-0000-0000000000f4');
select t.err('authenticated', $q$ select t.probe('lviv') $q$);
select t.ok(not (t.seen('lviv')).sees_search and (t.seen('lviv')).request like '%listing_unavailable%',
  'a member whose listing is farther than the limit neither sees nor reaches it');
select t.as_user('00000000-0000-0000-0000-0000000000f5');
select t.err('authenticated', $q$ select t.probe('no-point', false) $q$);
select t.ok(not (t.seen('no-point')).sees_search, 'a member without a listing point does not qualify for a distance limit');
select t.as_user('00000000-0000-0000-0000-0000000000f3');
select t.err('authenticated', $q$ select t.probe('near') $q$);
select t.ok((t.seen('near')).sees_search and (t.seen('near')).request is null, 'a member within the limit can send a request');
truncate rc;

reset role;
update public.listings set requests_max_km = null, requests_met_only = true where id = (select id from kyiv);
select t.as_user('00000000-0000-0000-0000-0000000000f3');
select t.err('authenticated', $q$ select t.probe('requested', false) $q$);
select t.ok(not (t.seen('requested')).sees_search and (t.seen('requested')).sees_row,
  'a member who already sent a request keeps the listing row after the owner tightens the rule');
select t.as_user('00000000-0000-0000-0000-0000000000f2');
select t.err('authenticated', $q$ select t.probe('not-met') $q$);
select t.ok(not (t.seen('not-met')).sees_search and (t.seen('not-met')).request like '%listing_unavailable%',
  'met-in-video only: a member who has not met anyone in video does not qualify');
truncate rc;

reset role;
with r as (
  insert into public.connection_requests (listing_id, owner_id, requester_id, status)
  select id, owner_id, '00000000-0000-0000-0000-0000000000f2', 'accepted' from public.listings
  where owner_id = '00000000-0000-0000-0000-0000000000e2' returning id, owner_id
)
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, status)
select id, owner_id, '00000000-0000-0000-0000-0000000000f2', now() - interval '2 days', now() - interval '2 days' + interval '1 hour', 'completed' from r;
select t.ok(public.has_met_in_video('00000000-0000-0000-0000-0000000000f2'), 'a completed meeting gives the met-in-video badge');
select t.as_user('00000000-0000-0000-0000-0000000000f2');
select t.err('authenticated', $q$ select t.probe('met') $q$);
select t.ok((t.seen('met')).sees_search and (t.seen('met')).request is null, 'a member who met someone in video qualifies');
truncate rc;

select t.ok(t.err('authenticated', $q$ select public.request_policy_allows('00000000-0000-0000-0000-0000000000f3',
  (select l from public.listings l where l.id = (select id from kyiv))) $q$) like '%permission denied%',
  'clients cannot test another member against a rule');
select t.ok(t.err('authenticated', $q$ select public.has_met_in_video('00000000-0000-0000-0000-0000000000f3') $q$)
  like '%permission denied%', 'clients cannot look up another member''s meetings');

-- ---------------------------------------------------------------- hide my listing in my country (T21)
reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000000a1', now() - interval '30 days'), -- owner in Warsaw, hides RU and BY
  ('00000000-0000-0000-0000-0000000000a2', now() - interval '30 days'), -- searcher whose listing is in RU
  ('00000000-0000-0000-0000-0000000000a3', now() - interval '30 days'); -- searcher whose listing is in PL
update public.profiles set display_name = 'Cty ' || right(id::text, 1), age_band = '35_44',
  photo_path = id || '/face.jpg', languages = '{uk}', verification_status = 'verified'
where id::text like '00000000-0000-0000-0000-0000000000a_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count)
values
  ('00000000-0000-0000-0000-0000000000a1', 'active', 'Warsaw home', 'PL', 'Warszawa', 52.23, 21.01, false, 0),
  ('00000000-0000-0000-0000-0000000000a2', 'draft', 'Draft in Moscow', 'RU', 'Moskva', 55.75, 37.62, false, 0),
  ('00000000-0000-0000-0000-0000000000a3', 'draft', 'Draft in Krakow', 'PL', 'Krakow', 50.06, 19.94, false, 0);
create temp table warsaw as select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000a1';
grant select on warsaw to anon, authenticated;
create function t.sees_warsaw() returns boolean language sql as
  $$ select exists (select 1 from public.search_listings(p_country => 'PL', p_limit => 30) s where s.id = (select id from warsaw)) $$;
grant execute on function t.sees_warsaw() to anon, authenticated;
create temp table cty (label text, v boolean);
grant all on cty to anon, authenticated;

-- a2 sends a request before the owner hides the listing.
select t.as_user('00000000-0000-0000-0000-0000000000a2');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request((select id from warsaw), 'Hello') $q$) is null,
  'before hiding, anyone may send a request');

select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(t.err('authenticated', $q$ update public.listings set hidden_in_countries = '{ru}'
  where owner_id = '00000000-0000-0000-0000-0000000000a1' $q$) like '%check%', 'country codes must be two capital letters');
select t.ok(t.err('authenticated', $q$ update public.listings set hidden_in_countries = '{RU,BY}'
  where owner_id = '00000000-0000-0000-0000-0000000000a1' $q$) is null, 'an owner can hide her listing in chosen countries');

select t.as_user('00000000-0000-0000-0000-0000000000a2');
select t.err('authenticated', $q$ insert into cty select 'ru-search', t.sees_warsaw() $q$);
select t.err('authenticated', $q$ insert into cty select 'ru-row', exists (select 1 from public.listings where id = (select id from warsaw)) $q$);
select t.ok(not (select v from cty where label = 'ru-search') and not (select v from cty where label = 'ru-row'),
  'a searcher located in a hidden country sees it neither in search nor in the table, even with an earlier request');
select t.err('authenticated', $q$ insert into cty select 'ru-map', exists (select 1 from public.map_listings(50, 19, 54, 23) m where m.id = (select id from warsaw)) $q$);
select t.ok((select v from cty where label = 'ru-map') is false, 'and the map does not show it');

select t.as_user('00000000-0000-0000-0000-0000000000a3');
select t.err('authenticated', $q$ insert into cty select 'pl', t.sees_warsaw() $q$);
select t.ok((select v from cty where label = 'pl'), 'a searcher located elsewhere sees it');
select set_config('request.headers', '{"cf-ipcountry": "BY"}', false);
select t.err('authenticated', $q$ insert into cty select 'pl-from-by', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'pl-from-by'), 'a request from a hidden country''s network hides it too');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request((select id from warsaw), 'Hello') $q$)
  like '%listing_unavailable%', 'and she cannot send a request from there');
select set_config('request.headers', '', false);

select t.as_user('00000000-0000-0000-0000-0000000000f5');
select t.err('authenticated', $q$ insert into cty select 'unknown', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'unknown'), 'a member whose location is unknown does not see it');
select t.as_user(null);
select t.err('anon', $q$ insert into cty select 'guest', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'guest'), 'guests do not see it');
select set_config('request.headers', '{"cf-ipcountry": "DE"}', false);
truncate cty;
select t.err('anon', $q$ insert into cty select 'guest-de', t.sees_warsaw() $q$);
select t.ok((select v from cty where label = 'guest-de'), 'a guest whose network is in another country sees it');
select set_config('request.headers', '', false);

select t.as_user('00000000-0000-0000-0000-0000000000a3');
select t.ok(t.err('authenticated', $q$ select public.viewer_countries('00000000-0000-0000-0000-0000000000a2') $q$)
  like '%permission denied%', 'clients cannot look up where another member is');
reset role;

\echo 'all database tests passed'
