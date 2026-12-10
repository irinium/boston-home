-- B48: my_account() reports where her profile photo stands in moderation.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

-- pia: a new member, no photo yet.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000010a1', 'pia@example.com');
create temp table b48 (status text);
grant all on b48 to authenticated;
create function pg_temp.status_of() returns text language plpgsql as $$
begin
  truncate b48;
  perform t.as_user('00000000-0000-0000-0000-0000000010a1');
  perform t.err('authenticated', $q$ insert into b48 select a ->> 'photo_status' from public.my_account() a $q$);
  perform t.as_user(null);
  return (select status from b48);
end $$;

select t.ok(pg_temp.status_of() = 'none', 'photo_status: none before any photo');

-- She uploads one: the storage trigger opens a pending review.
update public.profiles set photo_path = '00000000-0000-0000-0000-0000000010a1/one.jpg'
  where id = '00000000-0000-0000-0000-0000000010a1';
insert into public.photo_reviews (bucket_id, path, owner_id, status)
  values ('profile-photos', '00000000-0000-0000-0000-0000000010a1/one.jpg', '00000000-0000-0000-0000-0000000010a1', 'pending');
select t.ok(pg_temp.status_of() = 'pending', 'photo_status: pending while a moderator has not decided');
select t.ok(not public.is_trusted('00000000-0000-0000-0000-0000000010a1'), 'a pending photo does not make her trusted');

-- A photo without a review row is not approved either.
update public.profiles set photo_path = '00000000-0000-0000-0000-0000000010a1/unreviewed.jpg'
  where id = '00000000-0000-0000-0000-0000000010a1';
select t.ok(pg_temp.status_of() = 'pending', 'photo_status: pending when the photo has no review row');

-- Rejected: decide_photo clears photo_path, and the app should say so instead of "add a photo".
update public.photo_reviews set status = 'rejected', decided_at = now()
  where path = '00000000-0000-0000-0000-0000000010a1/one.jpg';
update public.profiles set photo_path = null where id = '00000000-0000-0000-0000-0000000010a1';
select t.ok(pg_temp.status_of() = 'rejected', 'photo_status: rejected after a moderator rejects her last photo');

-- A new upload after the rejection is pending again, then approved.
update public.profiles set photo_path = '00000000-0000-0000-0000-0000000010a1/two.jpg'
  where id = '00000000-0000-0000-0000-0000000010a1';
insert into public.photo_reviews (bucket_id, path, owner_id, status, created_at)
  values ('profile-photos', '00000000-0000-0000-0000-0000000010a1/two.jpg', '00000000-0000-0000-0000-0000000010a1', 'pending', now() + interval '1 second');
select t.ok(pg_temp.status_of() = 'pending', 'photo_status: pending again after a new upload');
update public.photo_reviews set status = 'approved', decided_at = now()
  where path = '00000000-0000-0000-0000-0000000010a1/two.jpg';
select t.ok(pg_temp.status_of() = 'approved', 'photo_status: approved once a moderator approves it');

-- Another member reads only her own status.
truncate b48;
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.err('authenticated', $q$ insert into b48 select a ->> 'photo_status' from public.my_account() a $q$);
select t.ok((select array_agg(status) from b48) = '{approved}', 'my_account returns only the caller''s own photo status');
select t.as_user(null);
