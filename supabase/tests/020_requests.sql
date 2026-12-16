-- Sending connection requests: contact filter on messages, duplicates, daily limits.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- bella (verified, new account)
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into seen select count(*) from public.search_listings()
  where photo_paths is null and approx_lat is null $q$);
select t.ok((select n from seen) = 4, 'search gives verified members no photo paths or coordinates either (T27)');
truncate seen;
select t.err('authenticated', 'insert into seen select count(*) from public.listings');
select t.ok((select n from seen) = 0, 'verified members cannot read other members'' listings from the table (T27)');
truncate seen;

select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-00000000000a'),
    'Напишіть мені в телеграм')
$q$) like '%contact_info_not_allowed%', 'messages with messenger names are rejected');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-00000000000a'),
    'мій номер +38 (067) 123-45-67')
$q$) like '%contact_info_not_allowed%', 'messages with phone numbers are rejected');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-00000000000a'),
    'Привіт! Мені дуже відгукується ваш текст, у мене теж є донька 2 років.')
$q$) is null, 'a clean request is sent');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-00000000000a'), 'ще раз, let us talk about the home')
$q$) like '%request_exists%', 'no duplicate open requests');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-000000000001'), 'Привіт, let us talk about the home')
$q$) is null, 'second request');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-000000000002'), 'Привіт, let us talk about the home')
$q$) is null, 'third request');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-000000000003'), 'Привіт, let us talk about the home')
$q$) like '%rate_limited%', 'new accounts are limited to 3 requests a day');
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests where requester_id = '00000000-0000-0000-0000-00000000000b' limit 1), true)
$q$) like '%request_not_found%', 'requesters cannot accept their own requests');
select t.ok(t.err('authenticated', $q$
  update public.connection_requests set status = 'accepted'
$q$) like '%permission denied%', 'request state cannot be edited directly');
