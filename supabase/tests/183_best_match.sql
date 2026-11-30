-- Best match sort and saved filters (T20).
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000000b1', now() - interval '30 days'), -- searcher with a draft listing
  ('00000000-0000-0000-0000-0000000000b2', now() - interval '30 days'), -- fits every condition
  ('00000000-0000-0000-0000-0000000000b3', now() - interval '30 days'), -- clashes on every condition
  ('00000000-0000-0000-0000-0000000000b4', now() - interval '30 days'), -- fits all but one
  ('00000000-0000-0000-0000-0000000000b5', now() - interval '30 days'); -- answered almost nothing
-- They passed the sign-up gate and consented to publishing (community rules, #18).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where id::text like '00000000-0000-0000-0000-0000000000b_';
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000000b_';
update public.profiles set display_name = 'Match ' || right(id::text, 1), age_band = '35_44',
  photo_path = id || '/face.jpg', languages = '{uk}', verification_status = 'verified'
where id::text like '00000000-0000-0000-0000-0000000000b_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count,
  partner_children, pets, pet_allergy, smoking, chronotype, living_arrangement, move_in, separate_rooms, expenses, diet)
values
  ('00000000-0000-0000-0000-0000000000b1', 'draft', 'Searcher in Cork', 'IE', 'Cork', 51.90, -8.47, true, 1,
    'any', '{}', true, 'no', 'early', 'new_place', 'asap', true, 'equal', 'any'),
  ('00000000-0000-0000-0000-0000000000b2', 'active', 'Great match Dublin', 'IE', 'Dublin', 53.35, -6.26, false, 0,
    'welcome', '{}', false, 'no', 'flexible', 'new_place', '3_6_months', true, 'discuss', null),
  ('00000000-0000-0000-0000-0000000000b3', 'active', 'Poor match Dublin', 'IE', 'Dublin', 53.35, -6.26, false, 0,
    'no_children', '{cat}', false, 'yes', 'night', 'my_place', '1_year_plus', false, 'proportional', null),
  ('00000000-0000-0000-0000-0000000000b4', 'active', 'Good match Dublin', 'IE', 'Dublin', 53.35, -6.26, false, 0,
    'any', '{}', false, 'outside_only', 'early', 'flexible', null, false, 'equal', null);
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count)
values ('00000000-0000-0000-0000-0000000000b5', 'draft', 'Sparse draft', 'PL', 'Warsaw', 52.23, 21.01, false, 0);
-- Newest first would be b4, b3, b2.
update public.listings set published_at = now() - (right(owner_id::text, 1)::int * -1 + 5) * interval '1 day'
where owner_id::text like '00000000-0000-0000-0000-0000000000b_';
create temp table bm (label text, titles text[], scores integer[]);
grant all on bm to anon, authenticated;

select t.as_user('00000000-0000-0000-0000-0000000000b1');
select t.err('authenticated', $q$ insert into bm select 'member', array_agg(s.title order by s.ordinality), array_agg(s.match_percent order by s.ordinality)
  from public.search_listings(p_country => 'IE', p_sort => 'best_match') with ordinality s $q$);
select t.ok((select titles from bm where label = 'member') = array['Great match Dublin', 'Good match Dublin', 'Poor match Dublin'],
  'best match sorts by how well the searcher''s own listing fits');
select t.ok((select scores from bm where label = 'member') = array[100, 86, 0],
  'the score is the share of comparable conditions that fit');
select t.err('authenticated', $q$ insert into bm select 'newest', array_agg(s.title order by s.ordinality), array_agg(s.match_percent order by s.ordinality)
  from public.search_listings(p_country => 'IE') with ordinality s $q$);
select t.ok((select titles from bm where label = 'newest') = array['Good match Dublin', 'Poor match Dublin', 'Great match Dublin']
  and (select scores from bm where label = 'newest') = array[86, 0, 100], 'other sorts keep their order and still carry the score');
select t.ok(t.err('authenticated', $q$ select * from public.search_listings(p_sort => 'random') $q$) like '%invalid_sort%',
  'unknown sorts are still rejected');

select t.as_user('00000000-0000-0000-0000-0000000000f5');
select t.err('authenticated', $q$ insert into bm select 'no-listing', array_agg(s.title order by s.ordinality), array_agg(s.match_percent order by s.ordinality)
  from public.search_listings(p_country => 'IE', p_sort => 'best_match') with ordinality s $q$);
select t.ok((select titles from bm where label = 'no-listing') = array['Good match Dublin', 'Poor match Dublin', 'Great match Dublin']
  and (select scores from bm where label = 'no-listing') = array[null, null, null]::integer[],
  'without an own listing there is no score, and best match falls back to newest');
select t.as_user(null);
select t.err('anon', $q$ insert into bm select 'guest', null, array_agg(match_percent)
  from public.search_listings(p_country => 'IE', p_sort => 'best_match') $q$);
select t.ok((select scores from bm where label = 'guest') = array[null, null, null]::integer[], 'guests get no score');
select t.ok(t.err('anon', $q$ select public.match_score(null, null) $q$) like '%permission denied%',
  'clients cannot call the score function directly');

select t.ok(public.match_score(
    (select l from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000000b1'),
    (select l from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000000b5')) = 100,
  'only conditions both sides answered count');

-- Saved filters
select t.as_user('00000000-0000-0000-0000-0000000000b1');
select t.ok(t.err('authenticated', $q$ insert into public.saved_filters (name, filters)
  values ('Dublin, no smoking', '{"country": "IE", "noSmoking": true}') $q$) is null, 'a member can save a filter set');
select t.ok(t.err('authenticated', $q$ insert into public.saved_filters (name, filters) values ('  ', '{}') $q$) like '%check%',
  'a saved filter needs a name');
select t.ok(t.err('authenticated', $q$ insert into public.saved_filters (name, filters) values ('List', '[1]') $q$) like '%check%',
  'the filters must be an object');
select t.ok(t.err('authenticated', $q$ insert into public.saved_filters (owner_id, name, filters)
  values ('00000000-0000-0000-0000-0000000000b2', 'Planted', '{}') $q$) like '%permission denied%',
  'a member cannot save filters for someone else');
select t.ok(t.err('authenticated', $q$ insert into public.saved_filters (name, filters)
  select 'Set ' || g, '{}' from generate_series(2, 11) g $q$) like '%saved_filters_limit%', 'at most 10 saved filter sets');
select t.ok(t.err('authenticated', $q$ insert into public.saved_filters (name, filters)
  select 'Set ' || g, '{}' from generate_series(2, 10) g $q$) is null, 'up to 10 are fine');
select t.as_user('00000000-0000-0000-0000-0000000000b2');
select t.err('authenticated', $q$ insert into bm select 'other', array_agg(name), null from public.saved_filters $q$);
select t.ok((select titles from bm where label = 'other') is null, 'members do not see each other''s saved filters');
select t.ok(t.err('authenticated', $q$ do $d$ begin
    delete from public.saved_filters;
    if (select count(*) from public.saved_filters) <> 0 then raise exception 'unexpected'; end if;
  end $d$ $q$) is null, 'deleting touches only own rows');
reset role;
select t.ok((select count(*) from public.saved_filters where owner_id = '00000000-0000-0000-0000-0000000000b1') = 10,
  'another member''s delete removed nothing');
select t.as_user(null);
select t.ok(t.err('anon', $q$ select * from public.saved_filters $q$) like '%permission denied%', 'guests have no saved filters');
reset role;
