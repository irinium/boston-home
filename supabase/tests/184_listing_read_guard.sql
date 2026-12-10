-- No bulk reads of listings (T27): owner-only table, listing_detail, photo access, report and block by listing.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-000000000091', now() - interval '30 days'), -- viewer
  ('00000000-0000-0000-0000-000000000092', now() - interval '30 days'), -- owner with a photo
  ('00000000-0000-0000-0000-000000000093', now() - interval '30 days'); -- second owner
-- They passed the sign-up gate and consented to publishing (community rules, #18).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where id::text like '00000000-0000-0000-0000-00000000009_';
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-00000000009_';
update public.profiles set display_name = 'Read ' || right(id::text, 1), age_band = '35_44',
  photo_path = id || '/face.jpg', languages = '{uk}', verification_status = 'verified'
where id::text like '00000000-0000-0000-0000-00000000009_';
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count, photo_paths)
values
  ('00000000-0000-0000-0000-000000000091', 'draft', 'Viewer draft home', 'NO', 'Oslo', 59.91, 10.75, false, 0, '{}'),
  ('00000000-0000-0000-0000-000000000092', 'active', 'Oslo home with photo', 'NO', 'Oslo', 59.91, 10.75, false, 0,
    '{00000000-0000-0000-0000-000000000092/p.jpg,00000000-0000-0000-0000-000000000092/q.jpg}'),
  ('00000000-0000-0000-0000-000000000093', 'active', 'Bergen home', 'NO', 'Bergen', 60.39, 5.32, false, 0, '{}');
-- Both are approved at upload (T70a); q.jpg is then put back in the queue by hand, as reports or
-- moderator tools may still do, to check that a photo in the queue stays hidden (T24).
insert into storage.objects (bucket_id, name) values
  ('listing-photos', '00000000-0000-0000-0000-000000000092/p.jpg'),
  ('listing-photos', '00000000-0000-0000-0000-000000000092/q.jpg');
select t.ok((select bool_and(status = 'approved') from public.photo_reviews
  where path like '00000000-0000-0000-0000-000000000092/%'), 'setup: listing photos are approved at upload');
update public.photo_reviews set status = 'pending', decided_at = null
  where path = '00000000-0000-0000-0000-000000000092/q.jpg';
select t.ok((select (s).photo_count = 1 and (s).photo_paths = '{00000000-0000-0000-0000-000000000092/p.jpg}'
  from (select public.to_listing_summary(l, null, null, null, true) s from public.listings l
        where l.owner_id = '00000000-0000-0000-0000-000000000092') x),
  'cards list and count only approved photos');
create temp table rd (label text, v text);
grant all on rd to anon, authenticated;

select t.as_user('00000000-0000-0000-0000-000000000091');
select t.err('authenticated', $q$ insert into rd select 'table', string_agg(title, ',') from public.listings $q$);
select t.ok((select v from rd where label = 'table') = 'Viewer draft home', 'a trusted member reads only her own listing from the table');
select t.err('authenticated', $q$ insert into rd select 'photo-before', count(*)::text from storage.objects
  where name = '00000000-0000-0000-0000-000000000092/p.jpg' $q$);
select t.ok((select v from rd where label = 'photo-before') = '0', 'listing photos are not readable before the listing is opened');
select t.err('authenticated', $q$ insert into rd select 'detail', array_to_string(photo_paths, ',')
  from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000092')) $q$);
select t.ok((select v from rd where label = 'detail') = '00000000-0000-0000-0000-000000000092/p.jpg',
  'the listing screen gets the photo paths, not the owner''s id');
select t.err('authenticated', $q$ insert into rd select 'photo-after', count(*)::text from storage.objects
  where name = '00000000-0000-0000-0000-000000000092/p.jpg' $q$);
select t.ok((select v from rd where label = 'photo-after') = '1', 'and then the photo is readable');
select t.err('authenticated', $q$ insert into rd select 'pending-photo', count(*)::text from storage.objects
  where name = '00000000-0000-0000-0000-000000000092/q.jpg' $q$);
select t.ok((select v from rd where label = 'pending-photo') = '0', 'a photo waiting for review stays unreadable after the listing is opened');
select t.err('authenticated', $q$ insert into rd select 'own', count(*)::text
  from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000091')) $q$);
select t.ok((select v from rd where label = 'own') = '1', 'an owner can open her own listing, even a draft');
select t.err('authenticated', $q$ insert into rd select 'missing', count(*)::text from public.listing_detail(gen_random_uuid()) $q$);
select t.ok((select v from rd where label = 'missing') = '0', 'an unknown listing gives nothing');

-- The listing screen spends the same daily budget as map cards; reopening is free.
reset role;
select t.ok((select count(*) from public.map_views where viewer_id = '00000000-0000-0000-0000-000000000091') = 1,
  'opening a listing spends one card, opening her own spends nothing');
update public.app_settings set map_daily_cards = 1;
select t.as_user('00000000-0000-0000-0000-000000000091');
select t.ok(t.err('authenticated', $q$ select * from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000093')) $q$)
  like '%rate_limited%', 'a new listing beyond the daily budget is refused');
select t.ok(t.err('authenticated', $q$ select * from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000092')) $q$)
  is null, 'a listing opened today still opens');
reset role;
update public.app_settings set map_daily_cards = 100;

select t.as_user('00000000-0000-0000-0000-000000000092');
select t.err('authenticated', $q$ insert into rd select 'owner-pending', array_to_string(photo_paths, ',')
  from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000092')) $q$);
select t.ok((select v from rd where label = 'owner-pending')
  = '00000000-0000-0000-0000-000000000092/p.jpg,00000000-0000-0000-0000-000000000092/q.jpg',
  'the owner still sees her photo that waits for review');
-- After 24 hours the photo needs the listing to be opened again.
update public.map_views set first_seen_at = now() - interval '25 hours' where viewer_id = '00000000-0000-0000-0000-000000000091';
select t.as_user('00000000-0000-0000-0000-000000000091');
select t.err('authenticated', $q$ insert into rd select 'photo-stale', count(*)::text from storage.objects
  where name = '00000000-0000-0000-0000-000000000092/p.jpg' $q$);
select t.ok((select v from rd where label = 'photo-stale') = '0', 'photo access ends 24 hours after the listing was opened');

-- Blocks and unverified accounts.
reset role;
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-000000000093', '00000000-0000-0000-0000-000000000091');
select t.as_user('00000000-0000-0000-0000-000000000091');
select t.err('authenticated', $q$ insert into rd select 'blocked', count(*)::text
  from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000093')) $q$);
select t.ok((select v from rd where label = 'blocked') = '0', 'a blocked member cannot open the listing');
update public.app_settings set selfie_verification_required = true;  -- untrusted since T70a: no selfie check
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok(t.err('authenticated', $q$ select * from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000092')) $q$)
  like '%verification_required%', 'accounts that are not trusted yet cannot open listing details');
update public.app_settings set selfie_verification_required = false;
select t.as_user(null);
select t.ok(t.err('anon', $q$ select * from public.listing_detail(gen_random_uuid()) $q$) like '%permission denied%',
  'guests cannot open listing details');
select t.as_user('00000000-0000-0000-0000-000000000091');
select t.ok(t.err('authenticated', $q$ select public.listing_photo_open_to_me('x') $q$) is null,
  'the photo check only answers for the caller herself');
reset role;

-- A listing cannot borrow another member's photos.
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-000000000094', now() - interval '30 days'), -- accomplice
  ('00000000-0000-0000-0000-000000000095', now() - interval '30 days'); -- victim with a paused listing
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where id::text in ('00000000-0000-0000-0000-000000000094', '00000000-0000-0000-0000-000000000095');
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where id::text in ('00000000-0000-0000-0000-000000000094', '00000000-0000-0000-0000-000000000095');
update public.profiles set display_name = 'Read ' || right(id::text, 1), age_band = '35_44',
  photo_path = id || '/face.jpg', languages = '{uk}', verification_status = 'verified'
where id::text in ('00000000-0000-0000-0000-000000000094', '00000000-0000-0000-0000-000000000095');
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count, photo_paths)
values
  ('00000000-0000-0000-0000-000000000095', 'paused', 'Victim home', 'NO', 'Oslo', 59.91, 10.75, false, 0,
    '{00000000-0000-0000-0000-000000000095/v.jpg}'),
  ('00000000-0000-0000-0000-000000000094', 'active', 'Borrowing home', 'NO', 'Oslo', 59.91, 10.75, false, 0,
    '{00000000-0000-0000-0000-000000000095/v.jpg}');
-- photo_paths are client-writable by the owner, so set them as an owner could.
update public.listings set photo_paths = '{00000000-0000-0000-0000-000000000095/v.jpg}'
where owner_id = '00000000-0000-0000-0000-000000000094';
insert into storage.objects (bucket_id, name) values ('listing-photos', '00000000-0000-0000-0000-000000000095/v.jpg');
select t.as_user('00000000-0000-0000-0000-000000000091');
select t.err('authenticated', $q$ insert into rd select 'borrowed', coalesce(array_to_string(photo_paths, ','), '')
  from public.listing_detail(t.lid('00000000-0000-0000-0000-000000000094')) $q$);
select t.ok((select v from rd where label = 'borrowed') = '', 'the listing screen drops photo paths outside the owner''s folder');
select t.err('authenticated', $q$ insert into rd select 'borrowed-photo', count(*)::text from storage.objects
  where name = '00000000-0000-0000-0000-000000000095/v.jpg' $q$);
select t.ok((select v from rd where label = 'borrowed-photo') = '0', 'and a borrowed path does not open another member''s photo');

-- Report and block by listing id, outside the budget.
reset role;
update public.app_settings set map_daily_cards = 0;
create temp table views_before as select count(*) n from public.map_views where viewer_id = '00000000-0000-0000-0000-000000000091';
select t.as_user('00000000-0000-0000-0000-000000000091');
select t.ok(t.err('authenticated', $q$ select public.report_listing(gen_random_uuid(), 'fake') $q$) like '%listing_unavailable%',
  'an unknown listing cannot be reported');
select t.ok(t.err('authenticated', $q$ select public.report_listing(t.lid('00000000-0000-0000-0000-000000000091'), 'fake') $q$)
  like '%listing_unavailable%', 'nor her own');
select t.ok(t.err('authenticated', $q$ select public.block_listing_owner(t.lid('00000000-0000-0000-0000-000000000094')) $q$) is null,
  'a member can block a listing''s owner by listing id, even with no budget left');
select t.ok(t.err('authenticated', $q$ select public.report_listing(t.lid('00000000-0000-0000-0000-000000000094'), 'fake', 'Stolen photos') $q$)
  is null, 'and report it after blocking');
select t.ok(t.err('authenticated', $q$ select public.listing_owner_for_action(t.lid('00000000-0000-0000-0000-000000000094')) $q$)
  like '%permission denied%', 'clients cannot look up a listing''s owner');
reset role;
select t.ok(exists (select 1 from public.blocks where blocker_id = '00000000-0000-0000-0000-000000000091'
  and blocked_id = '00000000-0000-0000-0000-000000000094'), 'the block is stored');
select t.ok(exists (select 1 from public.reports where reporter_id = '00000000-0000-0000-0000-000000000091'
  and reported_id = '00000000-0000-0000-0000-000000000094' and listing_id = t.lid('00000000-0000-0000-0000-000000000094')
  and details = 'Stolen photos'), 'the report names the owner and the listing');
select t.ok((select count(*) from public.map_views where viewer_id = '00000000-0000-0000-0000-000000000091') = (select n from views_before),
  'report and block spend no budget');
update public.app_settings set map_daily_cards = 100;
select t.as_user(null);
select t.ok(t.err('anon', $q$ select public.block_listing_owner(gen_random_uuid()) $q$) like '%permission denied%',
  'guests cannot block');
select t.ok(t.err('anon', $q$ select public.report_listing(gen_random_uuid(), 'fake') $q$) like '%permission denied%',
  'guests cannot report through the listing function');
reset role;
