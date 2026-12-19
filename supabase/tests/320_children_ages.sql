-- T73: children's age bands 0-3, 4-6, 7-12, 13-17 and the filters by children's ages and most children.
-- Own members and listings in their own country (IS), paused at the end so later files see none.
reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000073a1', now() - interval '30 days'),  -- no children
  ('00000000-0000-0000-0000-0000000073a2', now() - interval '30 days'),  -- one child, 4-6
  ('00000000-0000-0000-0000-0000000073a3', now() - interval '30 days');  -- three children, 0-3 and 13-17
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  select id, (select community_rules_version from public.app_settings), true
  from public.profiles where id::text like '00000000-0000-0000-0000-0000000073a_';
insert into public.listing_consents (user_id, policy_version)
  select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000073a_';
update public.profiles set verification_status = 'verified', display_name = 'T73', age_band = '35_44'
  where id::text like '00000000-0000-0000-0000-0000000073a_';
insert into public.listings (owner_id, status, title, country_code, city, has_children, children_count, children_age_bands)
values
  ('00000000-0000-0000-0000-0000000073a1', 'active', 'T73 1', 'IS', 'Reykjavik', false, 0, '{}'),
  ('00000000-0000-0000-0000-0000000073a2', 'active', 'T73 2', 'IS', 'Reykjavik', true, 1, '{4_6}'),
  ('00000000-0000-0000-0000-0000000073a3', 'active', 'T73 3', 'IS', 'Reykjavik', true, 3, '{0_3,13_17}');

-- an installed old build still sends the old bands: they are mapped, not refused
select t.as_user('00000000-0000-0000-0000-0000000073a2');
select t.ok(t.err('authenticated', $q$ update public.listings set children_age_bands = '{12_17,4_11}'
  where owner_id = '00000000-0000-0000-0000-0000000073a2' $q$) is null, 'an old build can still save its old bands');
reset role;
select t.as_user(null);
select t.ok((select children_age_bands = '{4_6,7_12,13_17}' from public.listings
  where owner_id = '00000000-0000-0000-0000-0000000073a2'), 'old bands from an old build are mapped to the new ones');
update public.listings set children_age_bands = '{4_6}' where owner_id = '00000000-0000-0000-0000-0000000073a2';
do $$ begin
  update public.listings set children_age_bands = '{5_9}' where owner_id = '00000000-0000-0000-0000-0000000073a2';
  perform t.ok(false, 'an unknown band is refused');
exception when check_violation then
  perform t.ok(true, 'an unknown band is refused');
end $$;
select t.ok(t.err('postgres', $q$ update public.listings set children_age_bands = '{0_3,4_6,7_12,13_17}'
  where owner_id = '00000000-0000-0000-0000-0000000073a1' $q$) is null, 'the four new bands are accepted');
update public.listings set children_age_bands = '{}' where owner_id = '00000000-0000-0000-0000-0000000073a1';

create function pg_temp.owners(p_child_ages text[], p_max_children integer) returns text language sql as $$
  select coalesce(string_agg(right((v.listing).owner_id::text, 1), ',' order by (v.listing).owner_id), '')
  from public.visible_listings(null, p_country => 'IS', p_child_ages => p_child_ages, p_max_children => p_max_children) v;
$$;
select t.ok(pg_temp.owners(null, null) = '1,2,3', 'no children filters: everyone shows');
select t.ok(pg_temp.owners('{4_6}', null) = '2', 'children''s ages: only listings with a child in that band');
select t.ok(pg_temp.owners('{4_6,13_17}', null) = '2,3', 'several bands: a child in any of them');
select t.ok(pg_temp.owners(null, 1) = '1,2', 'most children: at most that many');
select t.ok(pg_temp.owners(null, 0) = '1', 'most children 0: only listings without children');
select t.ok(pg_temp.owners('{0_3}', 2) = '', 'both filters together');

create temp table t73 (title text);
grant all on t73 to anon;
select t.err('anon', $q$ insert into t73 select title from public.search_listings(p_country => 'IS', p_child_ages => '{13_17}') $q$);
select t.ok((select string_agg(title, ',') from t73) = 'T73 3', 'search_listings passes the children filters on');
select t.ok(has_function_privilege('authenticated', 'public.map_listings(double precision, double precision, double precision, double precision, text, double precision, double precision, integer, public.age_band[], boolean, boolean, boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], integer, text[], integer)', 'execute')
  and not has_function_privilege('anon', 'public.map_listings(double precision, double precision, double precision, double precision, text, double precision, double precision, integer, public.age_band[], boolean, boolean, boolean, boolean, text[], public.living_arrangement[], public.move_in_timeline[], integer, text[], integer)', 'execute'),
  'the map takes the children filters, for members only');

update public.listings set status = 'paused' where owner_id::text like '00000000-0000-0000-0000-0000000073a_';
