-- Publishing listings, coordinate obfuscation and the search showcase for guests, unverified and verified members.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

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
-- Since T70a a photo is not needed; an untrusted account is one that has not passed the selfie
-- check while the switch is on.
update public.app_settings set selfie_verification_required = true;
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok(t.err('authenticated', $q$
  insert into public.listings (owner_id, status, title, country_code, city)
  values ('00000000-0000-0000-0000-00000000000c', 'active', 'Fake listing', 'UA', 'Kyiv')
$q$) like '%verification_required%', 'unverified account cannot publish');
select t.ok(t.err('authenticated', $q$
  insert into public.listings (owner_id, status, title, country_code, city)
  values ('00000000-0000-0000-0000-00000000000c', 'draft', 'Draft listing', 'UA', 'Kyiv')
$q$) is null, 'unverified account can prepare a draft');
update public.app_settings set selfie_verification_required = false;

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
