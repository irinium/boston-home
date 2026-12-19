-- T85: search with the trust, block and consent checks inline, and the summary built for the page only.
-- Own members and listings in their own country (LI); settings undone and listings paused at the end.
reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000085a1', now() - interval '30 days'),  -- searcher, with a listing
  ('00000000-0000-0000-0000-0000000085a2', now() - interval '30 days'),  -- withdrew her listing consent
  ('00000000-0000-0000-0000-0000000085a3', now() - interval '30 days'),  -- not verified
  ('00000000-0000-0000-0000-0000000085a4', now() - interval '30 days'),  -- suspended
  ('00000000-0000-0000-0000-0000000085a5', now() - interval '30 days'),  -- blocked by the searcher
  ('00000000-0000-0000-0000-0000000085a6', now() - interval '30 days');  -- plain, oldest listing
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  select id, (select community_rules_version from public.app_settings), true
  from public.profiles where id::text like '00000000-0000-0000-0000-0000000085a_';
insert into public.listing_consents (user_id, policy_version)
  select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000085a_';
update public.profiles set verification_status = 'verified', display_name = 'T85', age_band = '35_44'
  where id::text like '00000000-0000-0000-0000-0000000085a_' and id <> '00000000-0000-0000-0000-0000000085a3';
update public.profiles set display_name = 'T85', age_band = '35_44' where id = '00000000-0000-0000-0000-0000000085a3';
insert into public.listings (owner_id, status, title, country_code, city, has_children, children_count) values
  ('00000000-0000-0000-0000-0000000085a1', 'active', 'T85 1', 'LI', 'Vaduz', false, 0),
  ('00000000-0000-0000-0000-0000000085a2', 'active', 'T85 2', 'LI', 'Vaduz', false, 0),
  ('00000000-0000-0000-0000-0000000085a3', 'active', 'T85 3', 'LI', 'Vaduz', false, 0),
  ('00000000-0000-0000-0000-0000000085a4', 'active', 'T85 4', 'LI', 'Vaduz', false, 0),
  ('00000000-0000-0000-0000-0000000085a5', 'active', 'T85 5', 'LI', 'Vaduz', false, 0),
  ('00000000-0000-0000-0000-0000000085a6', 'active', 'T85 6', 'LI', 'Vaduz', false, 0);
-- the guard sets published_at to now() on insert; spread them out so "newest first" is defined
update public.listings set published_at = now() - (right(owner_id::text, 1)::int || ' hours')::interval
  where owner_id::text like '00000000-0000-0000-0000-0000000085a_';
update public.listing_consents set withdrawn_at = now() where user_id = '00000000-0000-0000-0000-0000000085a2';
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000085a4';
insert into public.blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-0000000085a1', '00000000-0000-0000-0000-0000000085a5');

create temp table t85 (who text, title text, match_percent integer);
grant all on t85 to anon, authenticated;

-- a guest: no consent, suspended out; the block is the searcher's own, so the guest sees her
select t.err('anon', $q$ insert into t85 select 'guest', title, null from public.search_listings(p_country => 'LI') $q$);
select t.ok((select string_agg(title, ',') from t85 where who = 'guest') = 'T85 1,T85 3,T85 5,T85 6',
  'guests: a withdrawn consent and a suspended owner hide the listing, newest first');

-- the selfie switch: an unverified owner disappears while verification is required
update public.app_settings set selfie_verification_required = true;
select t.err('anon', $q$ insert into t85 select 'selfie', title, null from public.search_listings(p_country => 'LI') $q$);
select t.ok((select string_agg(title, ',') from t85 where who = 'selfie') = 'T85 1,T85 5,T85 6',
  'with selfie verification required an unverified owner is not shown');
update public.app_settings set selfie_verification_required = false;

-- a member: not her own listing, not a blocked owner; the score is filled in on the page
select t.as_user('00000000-0000-0000-0000-0000000085a1');
select t.err('authenticated', $q$ insert into t85 select 'member', title, match_percent from public.search_listings(p_country => 'LI') $q$);
select t.ok((select string_agg(title, ',') from t85 where who = 'member') = 'T85 3,T85 6',
  'members: not her own listing and not someone she blocked');
select t.ok((select bool_and(match_percent is not null) from t85 where who = 'member'),
  'the match score is on every result of the page, also when not sorting by it');

-- paging: the second page continues the first in the same order
select t.err('authenticated', $q$ insert into t85 select 'p1', title, null from public.search_listings(p_country => 'LI', p_limit => 1) $q$);
select t.err('authenticated', $q$ insert into t85 select 'p2', title, null from public.search_listings(p_country => 'LI', p_limit => 1, p_offset => 1) $q$);
select t.ok((select string_agg(title, ',' order by who) from t85 where who in ('p1', 'p2')) = 'T85 3,T85 6',
  'pages follow the same order');

-- best match still sorts by the score
select t.err('authenticated', $q$ insert into t85 select 'best', title, match_percent from public.search_listings(p_country => 'LI', p_sort => 'best_match') $q$);
select t.ok((select count(*) = 2 from t85 where who = 'best'), 'best match returns the same listings');

reset role;
select t.as_user(null);
delete from public.blocks where blocker_id = '00000000-0000-0000-0000-0000000085a1';
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000085a4';
update public.listings set status = 'paused' where owner_id::text like '00000000-0000-0000-0000-0000000085a_';
