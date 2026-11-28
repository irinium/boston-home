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
-- Their profile photos were reviewed and approved (photo moderation).
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
select 'profile-photos', photo_path, id, 'approved', now() from public.profiles where photo_path is not null;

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

-- Accepting needs both women able to meet. Triggers are bypassed only to build the case
-- (a pending request from a suspended sender), which the suspension trigger would otherwise close.
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  select l.id, l.owner_id, '00000000-0000-0000-0000-00000000000d', ''
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-00000000000a'
  on conflict do nothing;
set session_replication_role = replica;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-00000000000d';
set session_replication_role = origin;
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(t.err('authenticated', $q$ select public.respond_to_request(
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-00000000000d' and status = 'pending' limit 1), true) $q$)
  like '%cannot_meet%', 'a request from a suspended account cannot be accepted');
select t.ok(t.err('authenticated', $q$ select public.respond_to_request(
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-00000000000d' and status = 'pending' limit 1), false) $q$)
  is null, 'but it can be declined');
reset role;
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-00000000000d';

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
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  values ((select id from ml), '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'again');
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

-- ---------------------------------------------------------------- photo moderation
reset role;
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000010'); -- gina: moderator
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-000000000010');
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);

select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(t.err('authenticated', $q$ insert into storage.objects (bucket_id, name, version)
  values ('listing-photos', '00000000-0000-0000-0000-000000000001/new.jpg', 'v1') $q$) is null, 'a member uploads a listing photo');
reset role;
select t.ok((select status from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/new.jpg') = 'pending',
  'a new photo waits for review');
update public.listings set photo_paths = array['00000000-0000-0000-0000-000000000001/new.jpg']
  where owner_id = '00000000-0000-0000-0000-000000000001';
create temp table pr as select id, path from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/new.jpg';
grant select on pr to authenticated, service_role;
create temp table seen_photos (n int);
grant all on seen_photos to authenticated;

select t.as_user('00000000-0000-0000-0000-000000000001');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 1,
  'the owner sees her own pending photo');
select t.ok((select status from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/new.jpg') = 'pending',
  'and can see that it is under review');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000003');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 0,
  'other members cannot load a pending photo');
select t.ok((select count(*) from public.photo_reviews where path not like auth.uid()::text || '/%') = 0,
  'members cannot see other people''s reviews');
reset role;

select t.ok(t.err('authenticated', $q$ select public.record_photo_hash((select id from pr), 1) $q$) like '%permission denied%',
  'clients cannot record hashes');
select t.ok(t.err('authenticated', $q$ select * from public.admin_photo_queue() $q$) like '%not_admin%',
  'members cannot read the photo queue');

-- hashes and duplicates
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('listing-photos', '00000000-0000-0000-0000-000000000002/copy.jpg') $q$);
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('profile-photos', '00000000-0000-0000-0000-000000000001/same.jpg') $q$);
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('profile-photos', '00000000-0000-0000-0000-000000000003/other.jpg') $q$);
reset role;
update public.listings set photo_paths = array['00000000-0000-0000-0000-000000000002/copy.jpg']
  where owner_id = '00000000-0000-0000-0000-000000000002';
select t.ok(t.err('service_role', $q$ select public.record_photo_hash((select id from pr), 81985529216486895) $q$) is null,
  'the hash function records a hash');
select t.ok(t.err('service_role', $q$ select public.record_photo_hash(
    (select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/same.jpg'), 81985529216486895) $q$) is null
  and t.err('service_role', $q$ select public.record_photo_hash(
    (select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), 81985529216486895 # 7) $q$) is null

  and t.err('service_role', $q$ select public.record_photo_hash(
    (select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000003/other.jpg'), -81985529216486896) $q$) is null,
  'hashes for the other photos are recorded');
select t.ok((select duplicate_of = (select id from pr) and duplicate_distance = 3 from public.photo_reviews
  where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), 'a near-identical photo of another account is flagged');
select t.ok((select duplicate_of is null from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/same.jpg'),
  'her own copies are not flagged');
select t.ok((select duplicate_of is null from public.photo_reviews where path = '00000000-0000-0000-0000-000000000003/other.jpg'),
  'an unrelated photo is not flagged');
select t.ok(public.photo_hash_distance(0, -1) = 64 and public.photo_hash_distance(5, 5) = 0, 'hash distance counts differing bits');
select t.ok(t.err('service_role', $q$ select public.record_photo_hash_failure((select id from pr)) $q$) is null,
  'the hash function records a failed attempt');
select t.ok((select hash_attempts from public.photo_reviews where id = (select id from pr)) = 1, 'failed attempts are counted');

-- the admin queue and decisions
create temp table prx as select id, path from public.photo_reviews;
grant select on prx to authenticated;
select t.as_user('00000000-0000-0000-0000-000000000010');
select set_config('request.jwt.claims', '{"aal": "aal1"}', false);
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 0,
  'a moderator without MFA cannot load pending photos');
reset role;
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 1,
  'a moderator can load a pending photo to review it');
select t.ok((select path from public.admin_photo_queue() limit 1) = '00000000-0000-0000-0000-000000000002/copy.jpg',
  'flagged duplicates come first in the queue');
select t.ok((select duplicate_path = '00000000-0000-0000-0000-000000000001/new.jpg' and duplicate_distance = 3 and hashed
  from public.admin_photo_queue() where path = '00000000-0000-0000-0000-000000000002/copy.jpg'),
  'the queue shows which photo it duplicates');
select t.ok((select count(*) from public.admin_photo_queue(p_limit := 1)) = 1, 'the photo queue honours the page size');
reset role;

select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo(
    (select id from prx where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), false, '') $q$)
  like '%reason_required%', 'rejecting a photo needs a reason');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo(
    (select id from prx where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), false, 'stolen photo') $q$) is null,
  'a moderator rejects a duplicate');

select t.ok((select photo_paths = '{}' from public.listings where owner_id = '00000000-0000-0000-0000-000000000002'),
  'a rejected photo is removed from her listing');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo((select id from pr), true) $q$) is null,
  'a moderator approves a photo');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo((select id from pr), false, 'changed my mind') $q$)
  like '%photo_not_pending%', 'a decided photo cannot be decided again');
select t.ok(exists (select 1 from public.moderation_log where action = 'reject_photo' and reason = 'stolen photo'
  and target_user_id = '00000000-0000-0000-0000-000000000002')
  and exists (select 1 from public.moderation_log where action = 'approve_photo' and target_user_id = '00000000-0000-0000-0000-000000000001'),
  'photo decisions are in the audit log');
insert into public.photo_reviews (bucket_id, path, owner_id) values
  ('profile-photos', '00000000-0000-0000-0000-000000000010/me.jpg', '00000000-0000-0000-0000-000000000010');
insert into prx select id, path from public.photo_reviews where path = '00000000-0000-0000-0000-000000000010/me.jpg';
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo(
    (select id from prx where path = '00000000-0000-0000-0000-000000000010/me.jpg'), true) $q$)
  like '%self_moderation%', 'a moderator cannot approve her own photo');

select t.as_user('00000000-0000-0000-0000-000000000003');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 1,
  'other members see the photo once it is approved');
reset role;

-- trust needs her own approved profile photo
reset role;
update public.profiles set verification_status = 'unverified' where id = '00000000-0000-0000-0000-000000000003';
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000003'), 'her own approved profile photo makes her trusted');
update public.profiles set photo_path = '00000000-0000-0000-0000-000000000003/other.jpg' where id = '00000000-0000-0000-0000-000000000003';
select t.ok(not public.is_trusted('00000000-0000-0000-0000-000000000003'), 'a pending profile photo does not make her trusted');
update public.photo_reviews set status = 'rejected', decided_at = now() where path = '00000000-0000-0000-0000-000000000003/other.jpg';
select t.ok(not public.is_trusted('00000000-0000-0000-0000-000000000003'), 'nor does a rejected one');
update public.profiles set photo_path = (select path from pr) where id = '00000000-0000-0000-0000-000000000003';
select t.ok(not public.is_trusted('00000000-0000-0000-0000-000000000003'), 'nor another woman''s approved photo');
update public.profiles set photo_path = id || '/face.jpg', verification_status = 'verified' where id = '00000000-0000-0000-0000-000000000003';

-- another woman's approved photo on a listing is not shown
update public.listings set photo_paths = array[(select path from pr)] where owner_id = '00000000-0000-0000-0000-000000000002';
update public.listings set photo_paths = '{}' where owner_id = '00000000-0000-0000-0000-000000000001';
select t.as_user('00000000-0000-0000-0000-000000000003');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = (select path from pr)) = 0,
  'a photo on someone else''s listing is not shown');
reset role;
update public.listings set photo_paths = array[(select path from pr)] where owner_id = '00000000-0000-0000-0000-000000000001';
update public.listings set photo_paths = '{}' where owner_id = '00000000-0000-0000-0000-000000000002';
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(t.err('authenticated', $q$ update storage.objects set version = 'v9' where name = (select path from pr) $q$) is null
  and (select version from storage.objects where name = (select path from pr)) is distinct from 'v9',
  'members cannot overwrite a photo in place');
reset role;

-- overwrites and deletes
update storage.objects set version = 'v2' where name = '00000000-0000-0000-0000-000000000001/new.jpg';
select t.ok((select status from public.photo_reviews where id = (select id from pr)) = 'pending'
  and (select phash is null from public.photo_reviews where id = (select id from pr)),
  'overwriting a photo sends it back to review');
update public.photo_reviews set status = 'approved' where id = (select id from pr);
update storage.objects set version = 'v2' where name = '00000000-0000-0000-0000-000000000001/new.jpg';
select t.ok((select status from public.photo_reviews where id = (select id from pr)) = 'approved',
  'other updates keep the decision');
delete from storage.objects where name = '00000000-0000-0000-0000-000000000001/same.jpg';
select t.ok(not exists (select 1 from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/same.jpg'),
  'deleting a photo removes its review');
select set_config('request.jwt.claims', '', false);

-- ---------------------------------------------------------------- push notifications
reset role;
update public.app_settings set paid_requests_enabled = false;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000e1'), -- erin: listing owner
  ('00000000-0000-0000-0000-0000000000e2'), -- fran: requester
  ('00000000-0000-0000-0000-0000000000e3'); -- gwen: stranger
update public.profiles set display_name = 'User ' || right(id::text, 2), photo_path = id || '/face.jpg'
where id::text like '00000000-0000-0000-0000-0000000000e_';
-- Trusted members need an approved profile photo (photo moderation).
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
select 'profile-photos', photo_path, id, 'approved', now() from public.profiles
where id::text like '00000000-0000-0000-0000-0000000000e_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng)
values ('00000000-0000-0000-0000-0000000000e1', 'active', 'Listing e1', 'PL', 'Kraków', 50.06, 19.94);
create function t.outbox(p_user text, p_kind text) returns integer language sql as $$
  select count(*)::integer from public.notification_outbox
  where user_id = p_user::uuid and kind = p_kind::public.notification_kind and sent_at is null
$$;
grant execute on function t.outbox(text, text) to service_role;
-- Signed-in members carry a Supabase Auth session id in their JWT, like in production.
insert into auth.sessions (id, user_id) select ('10000000' || substr(id::text, 9))::uuid, id
from auth.users where id::text like '00000000-0000-0000-0000-0000000000e_';
insert into auth.refresh_tokens (session_id) select id from auth.sessions;
create function t.as_member(p uuid) returns void language sql as $$
  select t.as_user(p);
  select set_config('request.jwt.claims',
    json_build_object('sub', p, 'session_id', '10000000' || substr(p::text, 9))::text, false);
$$;
grant execute on function t.as_member(uuid) to authenticated, service_role;

select t.as_user('00000000-0000-0000-0000-0000000000e2');
select set_config('request.jwt.claims', '{}', false);
select t.ok(t.err('authenticated', $q$ select public.register_push_token('ExponentPushToken[fran-phone-0001]', 'ios', 'uk') $q$)
  like '%session_required%', 'a device is registered only with a sign-in session');

select t.as_member('00000000-0000-0000-0000-0000000000e2');
select t.ok(t.err('authenticated', $q$ select public.register_push_token('ExponentPushToken[fran-phone-0001]', 'ios', 'uk') $q$) is null,
  'a member registers her device');
select t.ok(t.err('authenticated', $q$ select public.register_push_token('not a token', 'ios', 'uk') $q$) like '%invalid_push_token%',
  'malformed push tokens are rejected');
select t.ok(t.err('authenticated', $q$ select public.register_push_token('ExponentPushToken[fran-phone-0001]', 'web', 'uk') $q$)
  like '%invalid_platform%', 'only iOS and Android devices are registered');
select t.ok(t.err('authenticated', $q$ insert into public.push_tokens (token, user_id, platform)
  values ('ExponentPushToken[forged-token-01]', '00000000-0000-0000-0000-0000000000e1', 'ios') $q$) like '%permission denied%',
  'tokens cannot be inserted directly');
select t.ok(t.err('anon', $q$ select public.register_push_token('ExponentPushToken[guest-phone-01]', 'ios') $q$) like '%permission denied%',
  'guests cannot register devices');
select t.ok(t.err('authenticated', $q$
  select public.register_push_token('ExponentPushToken[fran-phone-000' || i || ']', 'android', 'en') from generate_series(2, 7) i
$q$) is null, 'she registers six more devices');
select t.ok((select count(*) from public.push_tokens where user_id = '00000000-0000-0000-0000-0000000000e2') = 5,
  'an account keeps at most 5 devices');
select t.ok(exists (select 1 from public.push_tokens where token = 'ExponentPushToken[fran-phone-0007]')
  and not exists (select 1 from public.push_tokens where token = 'ExponentPushToken[fran-phone-0001]'),
  'the oldest devices are dropped first');

select t.as_member('00000000-0000-0000-0000-0000000000e1');
select t.ok(t.err('authenticated', $q$ select public.register_push_token('ExponentPushToken[erin-phone-0001]', 'android', 'en') $q$) is null,
  'the owner registers her device');
select t.err('authenticated', 'insert into seen select count(*) from public.push_tokens');
select t.ok((select n from seen) = 1, 'a member sees only her own devices');
truncate seen;
select t.err('authenticated', $q$ delete from public.push_tokens where token = 'ExponentPushToken[fran-phone-0007]' $q$);
select t.ok(exists (select 1 from public.push_tokens where token = 'ExponentPushToken[fran-phone-0007]'),
  'a member cannot remove another member''s device');
select t.ok(t.err('authenticated', 'select * from public.notification_outbox') like '%permission denied%',
  'clients cannot read the outbox');
select t.ok(t.err('authenticated', 'select * from public.notification_preferences') like '%permission denied%',
  'clients cannot read preferences directly');
select t.ok(t.err('authenticated', 'select * from public.claim_push_batch()') like '%permission denied%',
  'clients cannot claim notifications');
select t.ok(t.err('authenticated', $q$ select public.enqueue_notification(auth.uid(), 'request_received', gen_random_uuid()) $q$)
  like '%permission denied%', 'clients cannot queue notifications');

-- A device that signs in to another account moves to it.
select t.as_member('00000000-0000-0000-0000-0000000000e3');
select t.err('authenticated', $q$ select public.register_push_token('ExponentPushToken[fran-phone-0003]', 'android', 'en') $q$);
select t.ok((select user_id from public.push_tokens where token = 'ExponentPushToken[fran-phone-0003]') = '00000000-0000-0000-0000-0000000000e3',
  'a shared device follows the account that signed in last');

-- New request -> the owner is told, with no name in the outbox.
select t.as_member('00000000-0000-0000-0000-0000000000e2');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000e1'), 'Привіт')
$q$) is null, 'fran sends erin a request');
reset role;
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e1', 'request_received') = 1, 'a new request queues a notification for the owner');

-- Claiming and sending
create temp table claimed as select * from public.claim_push_batch(100);
select t.ok((select count(*) from claimed) = 1 and (select token from claimed) = 'ExponentPushToken[erin-phone-0001]'
  and (select locale from claimed) = 'en', 'the batch has one line per device, with its language');
select t.ok(not exists (select 1 from public.claim_push_batch(100)), 'claimed rows are locked against a second run');
select public.finish_push_batch(array(select outbox_id from claimed), '{}', '{}');
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e1', 'request_received') = 0, 'sent rows are marked sent');
drop table claimed;

-- Accepting -> the requester is told; she has 4 devices left after one moved away.
select t.as_member('00000000-0000-0000-0000-0000000000e1');
select t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests where owner_id = auth.uid()), true)
$q$);
reset role;
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e2', 'request_accepted') = 1, 'accepting queues a notification for the requester');
create temp table claimed as select * from public.claim_push_batch(100);
select t.ok((select count(*) from claimed) = 4 and (select bool_and(locale = 'en') from claimed), 'every device of hers is in the batch');
-- The push service failed for this row, and said one device is gone.
select public.finish_push_batch('{}', array(select distinct outbox_id from claimed), '{ExponentPushToken[fran-phone-0004]}');
select t.ok(not exists (select 1 from public.push_tokens where token = 'ExponentPushToken[fran-phone-0004]'), 'dead device tokens are removed');
select t.ok((select send_after > now() + interval '1 minute' and attempts = 1 and locked_until is null from public.notification_outbox
  where id = (select distinct outbox_id from claimed)), 'a failed row is retried later with backoff');
update public.notification_outbox set send_after = now(), attempts = public.push_max_attempts() where id = (select distinct outbox_id from claimed);
select t.ok(not exists (select 1 from public.claim_push_batch(100)), 'after too many attempts a row is given up');
select t.ok((select skipped from public.notification_outbox where id = (select distinct outbox_id from claimed)), 'and marked as skipped');
drop table claimed;

-- Booking -> the owner is told, both get a reminder 10 minutes before the start.
insert into public.availability_slots (owner_id, starts_at, ends_at)
values ('00000000-0000-0000-0000-0000000000e1', date_trunc('day', now()) + interval '5 days 10 hours', date_trunc('day', now()) + interval '5 days 12 hours');
select t.as_member('00000000-0000-0000-0000-0000000000e2');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-0000000000e1'),
    date_trunc('day', now()) + interval '5 days 10 hours')
$q$) is null, 'fran books a meeting');
reset role;
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e1', 'meeting_booked') = 1, 'booking queues a notification for the owner');
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e2', 'meeting_booked') = 0, 'the woman who booked is not told about her own booking');
select t.ok((select count(*) from public.notification_outbox o join public.meetings m on m.id = o.ref_id
  where o.kind = 'meeting_starting' and o.send_after = m.starts_at - interval '10 minutes'
    and m.owner_id = '00000000-0000-0000-0000-0000000000e1') = 2,
  'both get a reminder when the room opens');
select t.ok(not exists (select 1 from public.claim_push_batch(100) where kind = 'meeting_starting'), 'reminders wait until the room opens');

-- Opting out drops what is waiting and stops new pushes.
select t.as_member('00000000-0000-0000-0000-0000000000e1');
select t.err('authenticated', 'insert into seen select public.my_push_enabled()::int');
select t.ok((select n from seen) = 1, 'push is on by default');
truncate seen;
select t.ok(t.err('authenticated', 'select public.set_push_enabled(false)') is null, 'she switches push off');
select t.err('authenticated', 'insert into seen select public.my_push_enabled()::int');
select t.ok((select n from seen) = 0, 'and the switch is saved');
truncate seen;
reset role;
select t.ok(not exists (select 1 from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e1' and sent_at is null),
  'switching off drops her queued notifications');
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e1', 'meeting_booked',
  (select id from public.meetings where owner_id = '00000000-0000-0000-0000-0000000000e1' and status = 'scheduled'));
select t.ok(not exists (select 1 from public.claim_push_batch(100) where token like '%erin%'), 'nothing is sent to her while push is off');
select t.as_member('00000000-0000-0000-0000-0000000000e1');
select t.err('authenticated', 'select public.set_push_enabled(true)');

-- The start time moves -> the reminder moves with it.
reset role;
update public.meetings set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour'
where owner_id = '00000000-0000-0000-0000-0000000000e1' and status = 'scheduled';
select t.ok((select send_after = (select starts_at from public.meetings where owner_id = '00000000-0000-0000-0000-0000000000e1' and status = 'scheduled')
  - interval '10 minutes' from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e2' and kind = 'meeting_starting'),
  'a moved meeting moves its reminder');

-- A reminder is sent when the room opens, and not after the start.
update public.meetings set starts_at = now() + interval '5 minutes', ends_at = now() + interval '65 minutes'
where owner_id = '00000000-0000-0000-0000-0000000000e1' and status = 'scheduled';
select t.ok(exists (select 1 from public.claim_push_batch(100) where kind = 'meeting_starting' and token like '%fran%'),
  'the reminder goes out once the room is open');

-- Cancelling: only the other woman is told, and pending reminders are dropped.
select t.as_member('00000000-0000-0000-0000-0000000000e2');
select t.ok(t.err('authenticated', $q$
  select public.cancel_meeting((select id from public.meetings where requester_id = auth.uid() and status = 'scheduled'))
$q$) is null, 'fran cancels the meeting');
reset role;
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e1', 'meeting_cancelled') = 1, 'the other woman is told about the cancellation');
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e2', 'meeting_cancelled') = 0, 'the woman who cancelled is not');
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e1', 'meeting_starting') = 0, 'reminders of a cancelled meeting are dropped');

-- A request withdrawn before sending is not announced; a suspended account gets nothing.
select t.as_member('00000000-0000-0000-0000-0000000000e1');
select t.err('authenticated', $q$ select public.register_push_token('ExponentPushToken[erin-phone-0001]', 'android', 'uk') $q$);
reset role;
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng)
values ('00000000-0000-0000-0000-0000000000e3', 'active', 'Listing e3', 'PL', 'Gdańsk', 54.35, 18.65);
select t.as_member('00000000-0000-0000-0000-0000000000e2');
select t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000e3'), 'Hi')
$q$);
select t.err('authenticated', $q$
  select public.withdraw_request((select id from public.connection_requests where owner_id = '00000000-0000-0000-0000-0000000000e3'))
$q$);
reset role;
create temp table claimed as select * from public.claim_push_batch(100);
select t.ok(not exists (select 1 from claimed where kind = 'request_received'), 'a withdrawn request is not announced');
select t.ok((select locale from claimed where kind = 'meeting_cancelled') = 'uk', 'the device language is updated on re-registration');
select public.finish_push_batch(array(select outbox_id from claimed), '{}', '{}');
drop table claimed;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000e1';
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e1', 'meeting_cancelled',
  (select id from public.meetings where owner_id = '00000000-0000-0000-0000-0000000000e1' limit 1));
delete from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e1' and sent_at is not null;
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e1', 'meeting_cancelled',
  (select id from public.meetings where owner_id = '00000000-0000-0000-0000-0000000000e1' limit 1));
select t.ok(not exists (select 1 from public.claim_push_batch(100)), 'a suspended account gets no pushes');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000000e1';

-- Nothing about a suspended account reaches the other woman (board B1).
select t.as_member('00000000-0000-0000-0000-0000000000e3');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request((select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000e1'), 'Hi')
$q$) is null, 'gwen sends erin a request');
reset role;
set session_replication_role = replica; -- suspend without the triggers that close her requests
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000e3';
set session_replication_role = origin;
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e1', 'request_received') = 1, 'the request is queued for erin');
select t.ok(not exists (select 1 from public.claim_push_batch(100) where token like '%erin%'),
  'a request from an account suspended since is not announced');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000000e3';
select t.as_member('00000000-0000-0000-0000-0000000000e1');
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests
    where owner_id = auth.uid() and requester_id = '00000000-0000-0000-0000-0000000000e3'), true)
$q$) is null, 'erin accepts gwen''s request');
reset role;
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e3', 'request_accepted') = 1, 'the answer is queued for gwen');
set session_replication_role = replica;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000e1';
set session_replication_role = origin;
select t.ok(not exists (select 1 from public.claim_push_batch(100) where kind = 'request_accepted'),
  'an answer from a suspended owner is not announced');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000000e1';

-- A session that Auth still keeps but that can no longer be used is signed out too: expired
-- (not_after passed) or with every refresh token revoked (refresh-token reuse).
delete from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e3';
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e3', 'request_accepted',
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-0000000000e3'));
update auth.sessions set not_after = now() - interval '1 minute' where user_id = '00000000-0000-0000-0000-0000000000e3';
select t.ok(not exists (select 1 from public.claim_push_batch(100) where token like '%fran-phone-0003%'),
  'a token whose sign-in session has expired gets no pushes');
delete from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e3';
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e3', 'request_accepted',
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-0000000000e3'));
update auth.sessions set not_after = now() + interval '1 day' where user_id = '00000000-0000-0000-0000-0000000000e3';
update auth.refresh_tokens set revoked = true
  where session_id in (select id from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000e3');
select t.ok(not exists (select 1 from public.claim_push_batch(100) where token like '%fran-phone-0003%'),
  'a token whose session lost every refresh token (reuse detected) gets no pushes');
delete from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e3';
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e3', 'request_accepted',
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-0000000000e3'));
insert into auth.refresh_tokens (session_id) select id from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000e3';
select t.ok(exists (select 1 from public.claim_push_batch(100) where token like '%fran-phone-0003%'),
  'the same token gets pushes again while the session is live (control)');

-- Version 2 refresh tokens keep no rows in auth.refresh_tokens, only an HMAC key on the session.
delete from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e3';
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e3', 'request_accepted',
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-0000000000e3'));
delete from auth.refresh_tokens where session_id in (select id from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000e3');
update auth.sessions set refresh_token_hmac_key = 'k' where user_id = '00000000-0000-0000-0000-0000000000e3';
select t.ok(exists (select 1 from public.claim_push_batch(100) where token like '%fran-phone-0003%'),
  'a session on version 2 refresh tokens (HMAC key, no token rows) still gets pushes');
select public.finish_push_batch('{}', '{}', '{}');
select t.ok(exists (select 1 from public.push_tokens where user_id = '00000000-0000-0000-0000-0000000000e3'), 'and its token is kept');
update auth.sessions set refresh_token_hmac_key = null where user_id = '00000000-0000-0000-0000-0000000000e3';
insert into auth.refresh_tokens (session_id) select id from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000e3';

-- Any sign-out stops pushes to that phone, even if the app never removed the token (board B2).
delete from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e3';
select public.enqueue_notification('00000000-0000-0000-0000-0000000000e3', 'request_accepted',
  (select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-0000000000e3'));
delete from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000e3';
select t.ok(not exists (select 1 from public.claim_push_batch(100) where token like '%fran-phone-0003%'),
  'a token whose sign-in session is gone gets no pushes');
select public.finish_push_batch('{}', '{}', '{}');
select t.ok(not exists (select 1 from public.push_tokens where user_id = '00000000-0000-0000-0000-0000000000e3'),
  'and is removed');

-- A block: nothing is announced between the two accounts.
select t.as_member('00000000-0000-0000-0000-0000000000e3');
select t.err('authenticated', $q$ insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), '00000000-0000-0000-0000-0000000000e2') $q$);
reset role;
select t.ok(t.outbox('00000000-0000-0000-0000-0000000000e2', 'request_declined') = 0, 'a block does not announce a decline');

-- Deleting the account removes her devices, preferences and queue.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e1';
delete from public.profiles where id = '00000000-0000-0000-0000-0000000000e1';
select t.ok(not exists (select 1 from public.push_tokens where user_id = '00000000-0000-0000-0000-0000000000e1')
  and not exists (select 1 from public.notification_outbox where user_id = '00000000-0000-0000-0000-0000000000e1')
  and not exists (select 1 from public.notification_preferences where user_id = '00000000-0000-0000-0000-0000000000e1'),
  'a deleted account leaves no devices, preferences or queued pushes');

\echo 'all database tests passed'
