-- Photo moderation: review queue and duplicate detection.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- photo moderation
reset role;
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000010'); -- gina: moderator
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-000000000010');
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);

select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(t.err('authenticated', $q$ insert into storage.objects (bucket_id, name, version)
  values ('listing-photos', '00000000-0000-0000-0000-000000000001/new.jpg', 'v1') $q$) is null, 'a member uploads a listing photo');
reset role;
select t.ok((select status from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/new.jpg') = 'approved'
  and (select decided_by is null from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/new.jpg'),
  'a new photo is approved at upload, with no moderator (T70a)');
-- The moderator tools below still work on a photo that is put back in the queue.
update public.photo_reviews set status = 'pending', decided_at = null where path = '00000000-0000-0000-0000-000000000001/new.jpg';
update public.listings set photo_paths = array['00000000-0000-0000-0000-000000000001/new.jpg']
  where owner_id = '00000000-0000-0000-0000-000000000001';
create temp table pr as select id, path from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/new.jpg';
grant select on pr to authenticated, service_role;
create temp table seen_photos (n int);
grant all on seen_photos to authenticated;

select t.as_user('00000000-0000-0000-0000-000000000001');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 1,
  'the owner sees her own pending photo');
select t.ok((select status from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/new.jpg') = 'pending',
  'and can see that it is under review');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000003');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 0,
  'other members cannot load a pending photo');
select t.ok((select count(*) from public.photo_reviews where path not like auth.uid()::text || '/%') = 0,
  'members cannot see other people''s reviews');
reset role;

select t.ok(t.err('authenticated', $q$ select public.record_photo_hash((select id from pr), 1) $q$) like '%permission denied%',
  'clients cannot record hashes');
select t.ok(t.err('authenticated', $q$ select * from public.admin_photo_queue() $q$) like '%not_admin%',
  'members cannot read the photo queue');

-- hashes and duplicates
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('listing-photos', '00000000-0000-0000-0000-000000000002/copy.jpg') $q$);
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('profile-photos', '00000000-0000-0000-0000-000000000001/same.jpg') $q$);
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('profile-photos', '00000000-0000-0000-0000-000000000003/other.jpg') $q$);
reset role;
update public.photo_reviews set status = 'pending', decided_at = null
  where path in ('00000000-0000-0000-0000-000000000002/copy.jpg', '00000000-0000-0000-0000-000000000001/same.jpg',
                 '00000000-0000-0000-0000-000000000003/other.jpg');
update public.listings set photo_paths = array['00000000-0000-0000-0000-000000000002/copy.jpg']
  where owner_id = '00000000-0000-0000-0000-000000000002';
select t.ok(t.err('service_role', $q$ select public.record_photo_hash((select id from pr), 81985529216486895) $q$) is null,
  'the hash function records a hash');
select t.ok(t.err('service_role', $q$ select public.record_photo_hash(
    (select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/same.jpg'), 81985529216486895) $q$) is null
  and t.err('service_role', $q$ select public.record_photo_hash(
    (select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), 81985529216486895 # 7) $q$) is null

  and t.err('service_role', $q$ select public.record_photo_hash(
    (select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000003/other.jpg'), -81985529216486896) $q$) is null,
  'hashes for the other photos are recorded');
select t.ok((select duplicate_of = (select id from pr) and duplicate_distance = 3 from public.photo_reviews
  where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), 'a near-identical photo of another account is flagged');
select t.ok((select duplicate_of is null from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/same.jpg'),
  'her own copies are not flagged');
select t.ok((select duplicate_of is null from public.photo_reviews where path = '00000000-0000-0000-0000-000000000003/other.jpg'),
  'an unrelated photo is not flagged');
select t.ok(public.photo_hash_distance(0, -1) = 64 and public.photo_hash_distance(5, 5) = 0, 'hash distance counts differing bits');
select t.ok(t.err('service_role', $q$ select public.record_photo_hash_failure((select id from pr)) $q$) is null,
  'the hash function records a failed attempt');
select t.ok((select hash_attempts from public.photo_reviews where id = (select id from pr)) = 1, 'failed attempts are counted');

-- the admin queue and decisions
create temp table prx as select id, path from public.photo_reviews;
grant select on prx to authenticated;
select t.as_user('00000000-0000-0000-0000-000000000010');
select set_config('request.jwt.claims', '{"aal": "aal1"}', false);
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 0,
  'a moderator without MFA cannot load pending photos');
reset role;
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 1,
  'a moderator can load a pending photo to review it');
select t.ok((select path from public.admin_photo_queue() limit 1) = '00000000-0000-0000-0000-000000000002/copy.jpg',
  'flagged duplicates come first in the queue');
select t.ok((select duplicate_path = '00000000-0000-0000-0000-000000000001/new.jpg' and duplicate_distance = 3 and hashed
  from public.admin_photo_queue() where path = '00000000-0000-0000-0000-000000000002/copy.jpg'),
  'the queue shows which photo it duplicates');
select t.ok((select count(*) from public.admin_photo_queue(p_limit := 1)) = 1, 'the photo queue honours the page size');
reset role;

select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo(
    (select id from prx where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), false, '') $q$)
  like '%reason_required%', 'rejecting a photo needs a reason');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo(
    (select id from prx where path = '00000000-0000-0000-0000-000000000002/copy.jpg'), false, 'stolen photo') $q$) is null,
  'a moderator rejects a duplicate');

select t.ok((select photo_paths = '{}' from public.listings where owner_id = '00000000-0000-0000-0000-000000000002'),
  'a rejected photo is removed from her listing');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo((select id from pr), true) $q$) is null,
  'a moderator approves a photo');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo((select id from pr), true) $q$)
  like '%photo_not_pending%', 'a photo a moderator approved cannot be approved again');
select t.ok(exists (select 1 from public.moderation_log where action = 'reject_photo' and reason = 'stolen photo'
  and target_user_id = '00000000-0000-0000-0000-000000000002')
  and exists (select 1 from public.moderation_log where action = 'approve_photo' and target_user_id = '00000000-0000-0000-0000-000000000001'),
  'photo decisions are in the audit log');
insert into public.photo_reviews (bucket_id, path, owner_id) values
  ('profile-photos', '00000000-0000-0000-0000-000000000010/me.jpg', '00000000-0000-0000-0000-000000000010');
insert into prx select id, path from public.photo_reviews where path = '00000000-0000-0000-0000-000000000010/me.jpg';
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo(
    (select id from prx where path = '00000000-0000-0000-0000-000000000010/me.jpg'), true) $q$)
  like '%self_moderation%', 'a moderator cannot approve her own photo');

-- Since T27 a member reads listing photos only of a listing she opened in the last 24 hours.
insert into public.map_views (viewer_id, kind, listing_id)
  select '00000000-0000-0000-0000-000000000003', 'card', id from public.listings
  where owner_id = '00000000-0000-0000-0000-000000000001';
select t.as_user('00000000-0000-0000-0000-000000000003');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = '00000000-0000-0000-0000-000000000001/new.jpg') = 1,
  'other members see the photo once it is approved');
reset role;

-- T70a: trust no longer depends on a profile photo; only the selfie switch and suspension matter.
reset role;
update public.profiles set verification_status = 'unverified' where id = '00000000-0000-0000-0000-000000000003';
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000003'), 'with an approved profile photo she is trusted');
update public.profiles set photo_path = '00000000-0000-0000-0000-000000000003/other.jpg' where id = '00000000-0000-0000-0000-000000000003';
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000003'), 'a photo in the queue does not change it');
update public.profiles set photo_path = null where id = '00000000-0000-0000-0000-000000000003';
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000003'), 'nor does having no photo at all');
update public.app_settings set selfie_verification_required = true;
select t.ok(not public.is_trusted('00000000-0000-0000-0000-000000000003'), 'with the selfie check switched on, an unverified member is not trusted');
update public.app_settings set selfie_verification_required = false;
update public.profiles set photo_path = id || '/face.jpg', verification_status = 'verified' where id = '00000000-0000-0000-0000-000000000003';

-- another woman's approved photo on a listing is not shown
update public.listings set photo_paths = array[(select path from pr)] where owner_id = '00000000-0000-0000-0000-000000000002';
update public.listings set photo_paths = '{}' where owner_id = '00000000-0000-0000-0000-000000000001';
select t.as_user('00000000-0000-0000-0000-000000000003');
set role authenticated;
select t.ok((select count(*) from storage.objects where name = (select path from pr)) = 0,
  'a photo on someone else''s listing is not shown');
reset role;
update public.listings set photo_paths = array[(select path from pr)] where owner_id = '00000000-0000-0000-0000-000000000001';
update public.listings set photo_paths = '{}' where owner_id = '00000000-0000-0000-0000-000000000002';
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(t.err('authenticated', $q$ update storage.objects set version = 'v9' where name = (select path from pr) $q$) is null
  and (select version from storage.objects where name = (select path from pr)) is distinct from 'v9',
  'members cannot overwrite a photo in place');
reset role;

-- overwrites and deletes
update storage.objects set version = 'v2' where name = '00000000-0000-0000-0000-000000000001/new.jpg';
select t.ok((select status from public.photo_reviews where id = (select id from pr)) = 'approved'
  and (select phash is null from public.photo_reviews where id = (select id from pr)),
  'overwriting a photo approves the new version at once and clears its hash');
update public.photo_reviews set status = 'approved' where id = (select id from pr);
update storage.objects set version = 'v2' where name = '00000000-0000-0000-0000-000000000001/new.jpg';
select t.ok((select status from public.photo_reviews where id = (select id from pr)) = 'approved',
  'other updates keep the decision');
delete from storage.objects where name = '00000000-0000-0000-0000-000000000001/same.jpg';
select t.ok(not exists (select 1 from public.photo_reviews where path = '00000000-0000-0000-0000-000000000001/same.jpg'),
  'deleting a photo removes its review');

-- T70a: photos are approved at upload; copies are still hashed and flagged, and a moderator can
-- take down an approved photo.
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('listing-photos', '00000000-0000-0000-0000-000000000003/copy2.jpg') $q$);
reset role;
-- her overwritten photo above lost its hash; give it back so the copy has something to match
update public.photo_reviews set phash = 81985529216486895 where id = (select id from pr);
create temp table pr2 as select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000003/copy2.jpg';
grant select on pr2 to authenticated, service_role;
update public.listings set photo_paths = array['00000000-0000-0000-0000-000000000003/copy2.jpg']
  where owner_id = '00000000-0000-0000-0000-000000000003';
select t.ok((select status = 'approved' and decided_by is null from public.photo_reviews where id = (select id from pr2)),
  'setup: the copy is approved at upload');
select t.ok((select (public.health_report() ->> 'photo_hash_backlog') is not null), 'the hash backlog is still reported');
select t.ok(t.err('service_role', $q$ select public.record_photo_hash((select id from pr2), 81985529216486895) $q$) is null,
  'the hasher records an approved photo');
select t.ok((select duplicate_of = (select id from pr) from public.photo_reviews where id = (select id from pr2)),
  'an approved photo is still hashed and flagged as a copy of another account''s photo');
select t.as_user('00000000-0000-0000-0000-000000000010');
set role authenticated;
select t.ok(exists (select 1 from public.admin_photo_queue() where id = (select id from pr2)),
  'a flagged copy approved at upload shows in the moderator queue');
reset role;
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo((select id from pr2), false, 'stolen photo') $q$) is null,
  'a moderator takes down a photo that was approved at upload');
select t.ok((select status = 'rejected' from public.photo_reviews where id = (select id from pr2))
  and (select photo_paths = '{}' from public.listings where owner_id = '00000000-0000-0000-0000-000000000003'),
  'and it is removed from her listing');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_photo((select id from pr2), true) $q$)
  like '%photo_not_pending%', 'a rejected photo stays rejected');
-- A reported member's photo approved at upload is in the queue while the report is open.
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.err('authenticated', $q$ insert into storage.objects (bucket_id, name) values ('profile-photos', '00000000-0000-0000-0000-000000000002/face2.jpg') $q$);
reset role;
create temp table pr3 as select id from public.photo_reviews where path = '00000000-0000-0000-0000-000000000002/face2.jpg';
grant select on pr3 to authenticated;
select t.as_user('00000000-0000-0000-0000-000000000010');
set role authenticated;
select t.ok(not exists (select 1 from public.admin_photo_queue() where id = (select id from pr3)),
  'a photo approved at upload is not in the queue without a reason');
reset role;
insert into public.reports (reporter_id, reported_id, reason, details)
  values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'inappropriate', 'test');
set role authenticated;
select t.ok(exists (select 1 from public.admin_photo_queue() where id = (select id from pr3)),
  'it is in the queue while its owner has an open report');
reset role;
delete from public.reports where reported_id = '00000000-0000-0000-0000-000000000002' and details = 'test';
-- the report also raised a behaviour signal; later files count signals from a clean state
delete from public.behaviour_signals where user_id = '00000000-0000-0000-0000-000000000002' and kind = 'reports';

-- The copy linked the two test accounts; later files count the link queue from a clean state.
delete from public.account_links where kind = 'same_photo'
  and user_a = '00000000-0000-0000-0000-000000000001' and user_b = '00000000-0000-0000-0000-000000000003';
select set_config('request.jwt.claims', '', false);
