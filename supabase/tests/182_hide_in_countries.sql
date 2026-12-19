-- Hide my listing in chosen countries (T21): network and listing country.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-000000000081', now() - interval '30 days'), -- owner in Warsaw, hides RU and BY
  ('00000000-0000-0000-0000-000000000082', now() - interval '30 days'), -- searcher whose listing is in RU
  ('00000000-0000-0000-0000-000000000083', now() - interval '30 days'); -- searcher whose listing is in PL
-- They passed the sign-up gate and consented to publishing (community rules, #18).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where id::text like '00000000-0000-0000-0000-00000000008_';
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-00000000008_';
update public.profiles set display_name = 'Cty ' || right(id::text, 1), age_band = '35_44',
  photo_path = id || '/face.jpg', languages = '{uk}', verification_status = 'verified'
where id::text like '00000000-0000-0000-0000-00000000008_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count)
values
  ('00000000-0000-0000-0000-000000000081', 'active', 'Warsaw home', 'PL', 'Warszawa', 52.23, 21.01, false, 0),
  ('00000000-0000-0000-0000-000000000082', 'draft', 'Draft in Moscow', 'RU', 'Moskva', 55.75, 37.62, false, 0),
  ('00000000-0000-0000-0000-000000000083', 'draft', 'Draft in Krakow', 'PL', 'Krakow', 50.06, 19.94, false, 0);
create temp table warsaw as select id from public.listings where owner_id = '00000000-0000-0000-0000-000000000081';
grant select on warsaw to anon, authenticated;
create function t.sees_warsaw() returns boolean language sql as
  $$ select exists (select 1 from public.search_listings(p_country => 'PL', p_limit => 30) s where s.id = (select id from warsaw)) $$;
grant execute on function t.sees_warsaw() to anon, authenticated;
create temp table cty (label text, v boolean);
grant all on cty to anon, authenticated;

-- a2 sends a request before the owner hides the listing.
select t.as_user('00000000-0000-0000-0000-000000000082');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request((select id from warsaw), 'Hello, let us talk about the home') $q$) is null,
  'before hiding, anyone may send a request');

select t.as_user('00000000-0000-0000-0000-000000000081');
select t.ok(t.err('authenticated', $q$ update public.listings set hidden_in_countries = '{ru}'
  where owner_id = '00000000-0000-0000-0000-000000000081' $q$) like '%check%', 'country codes must be two capital letters');
select t.ok(t.err('authenticated', $q$ update public.listings set hidden_in_countries = '{RU,BY}'
  where owner_id = '00000000-0000-0000-0000-000000000081' $q$) is null, 'an owner can hide her listing in chosen countries');

select t.as_user('00000000-0000-0000-0000-000000000082');
select set_config('request.headers', '{"cf-ipcountry": "DE"}', false);
select t.err('authenticated', $q$ insert into cty select 'ru-listing-de-network', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'ru-listing-de-network'),
  'a searcher whose own listing is in a hidden country does not see it, whatever her network');
select set_config('request.headers', '', false);
select t.err('authenticated', $q$ insert into cty select 'ru-search', t.sees_warsaw() $q$);
select t.err('authenticated', $q$ insert into cty select 'ru-row', exists (select 1 from public.listing_detail((select id from warsaw))) $q$);
select t.ok(not (select v from cty where label = 'ru-search') and not (select v from cty where label = 'ru-row'),
  'a searcher located in a hidden country sees it neither in search nor in the table, even with an earlier request');
select t.err('authenticated', $q$ insert into cty select 'ru-map', exists (select 1 from public.map_listings(50, 19, 54, 23) m where m.id = (select id from warsaw)) $q$);
select t.ok((select v from cty where label = 'ru-map') is false, 'and the map does not show it');

select t.as_user('00000000-0000-0000-0000-000000000083');
select t.err('authenticated', $q$ insert into cty select 'pl-no-network', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'pl-no-network'),
  'her own listing country alone never reveals it: without a known network country it stays hidden');
select set_config('request.headers', '{"cf-ipcountry": "PL"}', false);
select t.err('authenticated', $q$ insert into cty select 'pl', t.sees_warsaw() $q$);
select t.ok((select v from cty where label = 'pl'), 'a searcher whose network is in another country sees it');
select set_config('request.headers', '{"cf-ipcountry": "T1"}', false);
select t.err('authenticated', $q$ insert into cty select 'tor', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'tor'), 'Tor (T1) counts as unknown, so it stays hidden');
select set_config('request.headers', '{"cf-ipcountry": "BY"}', false);
select t.err('authenticated', $q$ insert into cty select 'pl-from-by', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'pl-from-by'), 'a request from a hidden country''s network hides it too');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request((select id from warsaw), 'Hello, let us talk about the home') $q$)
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

select t.as_user('00000000-0000-0000-0000-000000000083');
select t.ok(t.err('authenticated', $q$ select public.hidden_by_country('00000000-0000-0000-0000-000000000082', null) $q$)
  like '%permission denied%', 'clients cannot test where another member is');
reset role;

-- The country rule sits next to the publishing consent (#18): without it the listing is hidden
-- even from a network country she did not hide.
delete from public.listing_consents where user_id = '00000000-0000-0000-0000-000000000081';
select set_config('request.headers', '{"cf-ipcountry": "DE"}', false);
select t.as_user(null);
truncate cty;
select t.err('anon', $q$ insert into cty select 'guest-de-no-consent', t.sees_warsaw() $q$);
select t.ok(not (select v from cty where label = 'guest-de-no-consent'), 'the publishing consent still applies');
select set_config('request.headers', '', false);
reset role;
insert into public.listing_consents (user_id, policy_version) values ('00000000-0000-0000-0000-000000000081', 1);
