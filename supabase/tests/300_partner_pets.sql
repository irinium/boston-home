-- B59: a listing says whether a partner's pets are welcome, like a partner's children.
-- Own members and listings in their own country (IS), paused at the end so later files see none.
reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000059a1', now() - interval '30 days'),  -- has a cat
  ('00000000-0000-0000-0000-0000000059a2', now() - interval '30 days');  -- no pets wanted
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  select id, (select community_rules_version from public.app_settings), true
  from public.profiles where id::text like '00000000-0000-0000-0000-0000000059a_';
insert into public.listing_consents (user_id, policy_version)
  select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000059a_';
update public.profiles set verification_status = 'verified', display_name = 'B59', age_band = '35_44'
  where id::text like '00000000-0000-0000-0000-0000000059a_';
insert into public.listings (owner_id, status, title, country_code, city, pets)
  values ('00000000-0000-0000-0000-0000000059a1', 'active', 'B59 cat', 'IS', 'Reykjavik', '{cat}'),
         ('00000000-0000-0000-0000-0000000059a2', 'draft', 'B59 no pets', 'IS', 'Reykjavik', '{}');

select t.ok((select partner_pets from public.listings where owner_id = '00000000-0000-0000-0000-0000000059a1') = 'any',
  'partner_pets defaults to either way');

select t.as_user('00000000-0000-0000-0000-0000000059a2');
select t.ok(t.err('authenticated', $q$ update public.listings set partner_pets = 'no_pets'
  where owner_id = auth.uid() $q$) is null, 'a member sets partner_pets on her own listing');
select t.ok(t.err('authenticated', $q$ update public.listings set partner_pets = 'maybe'
  where owner_id = auth.uid() $q$) like '%invalid input value%', 'only welcome, no_pets and any are accepted');

create temp table b59 (title text, partner_pets text, match_percent integer);
grant all on b59 to authenticated;
select t.err('authenticated', $q$ insert into b59 select s.title, s.partner_pets, s.match_percent
  from public.search_listings(p_country => 'IS') s $q$);
select t.ok((select partner_pets from b59 where title = 'B59 cat') = 'any', 'search results carry partner_pets');

reset role;
select t.ok(public.match_score(
    (select l from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000059a2'),
    (select l from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000059a1')) = 50,
  'no pets wanted clashes with a listing that has pets (children fit, pets do not)');
update public.listings set partner_pets = 'any' where owner_id = '00000000-0000-0000-0000-0000000059a2';
select t.ok(public.match_score(
    (select l from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000059a2'),
    (select l from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000059a1')) = 100,
  'either way fits a listing with pets');

update public.listings set partner_pets = 'welcome' where owner_id = '00000000-0000-0000-0000-0000000059a1';
select t.ok(public.export_user_data('00000000-0000-0000-0000-0000000059a1') -> 'listing' ->> 'partner_pets' = 'welcome',
  'the data export lists partner_pets');

update public.listings set status = 'paused' where owner_id::text like '00000000-0000-0000-0000-0000000059a_';
