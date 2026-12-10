-- B55: the languages filter can also keep members who did not say which languages they speak.
-- Own members and listings in their own country (IS), so earlier files cannot change the result.
reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000055a1', now() - interval '30 days'),  -- did not say
  ('00000000-0000-0000-0000-0000000055a2', now() - interval '30 days'),  -- speaks Polish
  ('00000000-0000-0000-0000-0000000055a3', now() - interval '30 days');  -- speaks Ukrainian
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  select id, (select community_rules_version from public.app_settings), true
  from public.profiles where id::text like '00000000-0000-0000-0000-0000000055a_';
insert into public.listing_consents (user_id, policy_version)
  select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000055a_';
update public.profiles set verification_status = 'verified', display_name = 'B55', age_band = '35_44',
  languages = case right(id::text, 1) when '1' then '{}'::text[] when '2' then '{pl}'::text[] else '{uk}'::text[] end
  where id::text like '00000000-0000-0000-0000-0000000055a_';
insert into public.listings (owner_id, status, title, country_code, city)
  select id, 'active', 'B55 ' || right(id::text, 1), 'IS', 'Reykjavik'
  from public.profiles where id::text like '00000000-0000-0000-0000-0000000055a_';

create function pg_temp.owners(p_languages text[]) returns text language sql as $$
  select coalesce(string_agg(right((v.listing).owner_id::text, 1), ',' order by (v.listing).owner_id), '')
  from public.visible_listings(null, p_country => 'IS', p_languages => p_languages) v;
$$;

select t.ok(pg_temp.owners(null) = '1,2,3', 'no languages filter: everyone shows');
select t.ok(pg_temp.owners('{uk}') = '3', 'languages filter: only members who speak it');
select t.ok(pg_temp.owners('{uk,none}') = '1,3', 'languages filter with none: also the member who did not say');
select t.ok(pg_temp.owners('{none}') = '1', 'languages filter with none only: just the members who did not say');

do $$ begin
  update public.profiles set languages = '{none}' where id = '00000000-0000-0000-0000-0000000055a3';
  perform t.ok(false, 'none cannot be a profile language');
exception when check_violation then
  perform t.ok(true, 'none cannot be a profile language');
end $$;

update public.listings set status = 'paused' where owner_id::text like '00000000-0000-0000-0000-0000000055a_';
