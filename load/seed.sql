-- Load-test data for a LOCAL Supabase stack only (GitHub Actions or `supabase start` on a laptop).
-- Never run this against the cloud projects. Usage:
--   psql "$DB_URL" -v n=2000 -f load/seed.sql
-- Creates :n members (ids 10000000-0000-4000-8000-<12 hex digits>), every one trusted, with an
-- active listing spread over twelve European countries and random conditions.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, created_at, email)
select ('10000000-0000-4000-8000-' || lpad(to_hex(g), 12, '0'))::uuid,
       now() - (g % 300) * interval '1 day',
       'load' || g || '@load.test'
from generate_series(1, :n) g;

insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select p.id, (select community_rules_version from public.app_settings), true
from public.profiles p where p.id::text like '10000000-0000-4000-8000-%';

insert into public.listing_consents (user_id, policy_version)
select p.id, 1 from public.profiles p where p.id::text like '10000000-0000-4000-8000-%';

update public.profiles p
set verification_status = 'verified',
    display_name = 'Load ' || right(p.id::text, 5),
    age_band = (array['18_24', '25_34', '35_44', '45_54', '55_plus'])[1 + (('x' || right(p.id::text, 4))::bit(16)::int % 5)]::public.age_band,
    languages = case ('x' || right(p.id::text, 3))::bit(12)::int % 5
                  when 0 then '{uk}'::text[] when 1 then '{uk,en}'::text[] when 2 then '{en}'::text[]
                  when 3 then '{pl,uk}'::text[] else '{}'::text[] end
where p.id::text like '10000000-0000-4000-8000-%';

with c(i, code, city, lat, lng) as (values
  (0, 'UA', 'Kyiv', 50.45, 30.52), (1, 'PL', 'Warsaw', 52.23, 21.01), (2, 'DE', 'Berlin', 52.52, 13.40),
  (3, 'CZ', 'Prague', 50.08, 14.43), (4, 'IT', 'Rome', 41.90, 12.50), (5, 'ES', 'Madrid', 40.42, -3.70),
  (6, 'PT', 'Lisbon', 38.72, -9.14), (7, 'FR', 'Paris', 48.86, 2.35), (8, 'RO', 'Bucharest', 44.43, 26.10),
  (9, 'LV', 'Riga', 56.95, 24.11), (10, 'NL', 'Amsterdam', 52.37, 4.90), (11, 'AT', 'Vienna', 48.21, 16.37)
), m as (
  select p.id, ('x' || right(p.id::text, 6))::bit(24)::int as h
  from public.profiles p where p.id::text like '10000000-0000-4000-8000-%'
)
insert into public.listings (owner_id, status, title, about, looking_for, country_code, city, approx_lat, approx_lng,
                             has_children, children_count, pets, smoking, living_arrangement, move_in)
select m.id, 'active',
       'Looking for a calm housemate ' || (m.h % 1000),
       'Load-test listing. I work from home, like quiet evenings and books.',
       'Someone tidy and kind.',
       c.code, c.city, c.lat + ((m.h % 100) - 50) / 500.0, c.lng + ((m.h / 100 % 100) - 50) / 500.0,
       m.h % 4 = 0, case when m.h % 4 = 0 then 1 + m.h % 2 else 0 end,
       case when m.h % 3 = 0 then array['cat'] else '{}' end,
       (array['no', 'outside_only', 'yes'])[1 + m.h % 3]::public.smoking_pref,
       (array['my_place', 'partner_place', 'new_place', 'flexible'])[1 + m.h % 4]::public.living_arrangement,
       (array['asap', '3_6_months', '1_year_plus'])[1 + m.h % 3]::public.move_in_timeline
from m join c on c.i = m.h % 12;

commit;
analyze;
select count(*) as active_listings from public.listings where status = 'active';
