-- Map of listings: approximate points, cards and the daily per-member budget.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000000d1', now() - interval '30 days'), -- mia: map viewer
  ('00000000-0000-0000-0000-0000000000d2', now() - interval '30 days'), -- Lisboa
  ('00000000-0000-0000-0000-0000000000d3', now() - interval '30 days'), -- Porto, smokes
  ('00000000-0000-0000-0000-0000000000d4', now() - interval '30 days'); -- Fiji, near the antimeridian
update public.profiles set verification_status = 'verified', display_name = 'Map ' || right(id::text, 1),
  age_band = '25_34', photo_path = id || '/face.jpg', languages = '{pt}'
where id::text like '00000000-0000-0000-0000-0000000000d_';
-- Listings are shown only while their owner's art. 9 consent is in force (190_community_rules.sql).
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000000d_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count, smoking, photo_paths)
values
  ('00000000-0000-0000-0000-0000000000d1', 'active', 'Mia', 'PT', 'Lisboa', 38.7223, -9.1393, false, 0, 'no', '{}'),
  ('00000000-0000-0000-0000-0000000000d2', 'active', 'Lisboa home', 'PT', 'Lisboa', 38.7223, -9.1393, true, 1, 'no', '{00000000-0000-0000-0000-0000000000d2/a.jpg}'),
  ('00000000-0000-0000-0000-0000000000d3', 'active', 'Porto home', 'PT', 'Porto', 41.1579, -8.6291, false, 0, 'yes', '{}'),
  ('00000000-0000-0000-0000-0000000000d4', 'active', 'Fiji home', 'FJ', 'Taveuni', -16.85, 179.9, false, 0, 'no', '{}');
-- Cards list only approved photos (T24).
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
  values ('listing-photos', '00000000-0000-0000-0000-0000000000d2/a.jpg', '00000000-0000-0000-0000-0000000000d2', 'approved', now());
create temp table map_ids (title text);
grant all on map_ids to authenticated;
-- Listing ids by title, readable whatever RLS would show the viewer.
create temp table map_lid as select id, title, approx_lat, approx_lng from public.listings where owner_id::text like '00000000-0000-0000-0000-0000000000d_';
grant select on map_lid to authenticated;

select t.as_user(null);
select t.ok(t.err('anon', $q$ select * from public.map_listings(30, -10, 45, 0) $q$) like '%permission denied%',
  'guests cannot load map points');
select t.ok(t.err('anon', $q$ select * from public.map_listing_cards(array[gen_random_uuid()]) $q$) like '%permission denied%',
  'guests cannot load map cards');
-- Untrusted since T70a: not past the selfie check while the switch is on (a photo is not needed).
update public.app_settings set selfie_verification_required = true;
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(30, -10, 45, 0) $q$) like '%verification_required%',
  'accounts that are not trusted yet cannot load map points');
select t.ok(t.err('authenticated', $q$ select * from public.map_listing_cards(array[gen_random_uuid()]) $q$) like '%verification_required%',
  'accounts that are not trusted yet cannot load map cards');
update public.app_settings set selfie_verification_required = false;

select t.as_user('00000000-0000-0000-0000-0000000000d1');
select t.ok(t.err('authenticated', $q$ select * from public.visible_listings(null) $q$) like '%permission denied%',
  'clients cannot call the shared visibility rule directly');
select t.ok(t.err('authenticated', $q$ select public.spend_map_budget('00000000-0000-0000-0000-0000000000d1', 'card', '{}', 0) $q$)
  like '%permission denied%', 'clients cannot touch the map budget');
select t.ok(t.err('authenticated', $q$ select * from public.map_views $q$) like '%permission denied%',
  'clients cannot read who saw which listing');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(45, -10, 30, 0) $q$) like '%invalid_bounds%',
  'a box with south above north is rejected');
select t.ok(t.err('authenticated', $q$ select * from public.map_listings(30, -200, 45, 0) $q$) like '%invalid_bounds%',
  'longitudes outside -180..180 are rejected');

select t.err('authenticated', $q$ insert into map_ids select l.title from public.map_listings(36, -10, 43, -6) m
  join map_lid l on l.id = m.id and l.approx_lat = m.approx_lat and l.approx_lng = m.approx_lng $q$);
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
  join map_lid l using (id) where l.title = 'Lisboa home' $q$);
select t.ok((select n from seen) = 1, 'a point-sized box is widened to 10 km');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(-20, 179.5, -14, -179.5) m
  join map_lid l using (id) where l.title = 'Fiji home' $q$);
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
select t.ok((select array_agg(title) from map_ids) = '{"Lisboa home|lt_10|00000000-0000-0000-0000-0000000000d2/a.jpg"}',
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
         where t.has_point(id))
        union all
        (select id from public.search_listings(p_country => f.country, p_has_children => f.has_children,
           p_no_pets => f.no_pets, p_no_smoking => f.no_smoking, p_languages => f.languages, p_limit => 30)
         where t.has_point(id)
         except
         select id from public.map_listings(-90, -180, 90, 180, p_country => f.country, p_has_children => f.has_children,
           p_no_pets => f.no_pets, p_no_smoking => f.no_smoking, p_languages => f.languages))
      ) then
        raise exception 'map and search differ for %', f;
      end if;
    end loop;
  end $d$ $q$) is null, 'map and search return the same listings for the same filters');

reset role;
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1');
select t.as_user('00000000-0000-0000-0000-0000000000d1');
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(36, -10, 43, -6) m
  join map_lid l using (id) where l.title = 'Lisboa home' $q$);
select t.ok((select n from seen) = 0, 'a block hides the listing from the map');
truncate seen;
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listing_cards(
  (select array_agg(id) from map_lid where title = 'Lisboa home')) $q$);
select t.ok((select n from seen) = 0, 'and from the map cards');
truncate seen;
reset role;
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000d3';
select t.as_user('00000000-0000-0000-0000-0000000000d1');
select t.err('authenticated', $q$ insert into seen select count(*) from public.map_listings(36, -10, 43, -6) $q$);
select t.ok((select n from seen) = 0, 'suspended owners disappear from the map');
truncate seen;
reset role;
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000000d3';
delete from public.blocks where blocker_id = '00000000-0000-0000-0000-0000000000d2';

-- B7: tiling the map cannot copy the base. Budgets are distinct listings per member per 24 hours.
delete from public.map_views;
update public.app_settings set map_daily_points = 3, map_daily_cards = 1;
select t.as_user('00000000-0000-0000-0000-0000000000d1');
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
select t.as_user('00000000-0000-0000-0000-0000000000d1');
select t.ok(t.err('authenticated', $q$ select * from public.map_listing_cards(
  (select array_agg(id) from map_lid where title = 'Porto home')) $q$) is null,
  'the budget refills 24 hours after the first view');
reset role;
update public.app_settings set map_daily_points = 2000, map_daily_cards = 100;
delete from public.map_views;
