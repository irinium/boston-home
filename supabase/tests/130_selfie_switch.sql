-- The selfie check switch.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- selfie check switch
-- Launch phase (default): every member who is not suspended counts, with or without a photo (T70a).
-- With the switch on, only verified members count.
reset role;
update public.profiles set verification_status = 'unverified', is_suspended = false
where id = '00000000-0000-0000-0000-000000000001';
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000001'), 'without the selfie check a member with a photo is trusted');
select t.ok(public.is_trusted('00000000-0000-0000-0000-00000000000c'), 'without the selfie check a member without a photo is trusted too');
update public.app_settings set selfie_verification_required = true;
select t.ok(not public.is_trusted('00000000-0000-0000-0000-000000000001'), 'with the selfie check on, a photo alone is not enough');
select t.ok(public.is_trusted('00000000-0000-0000-0000-000000000002'), 'with the selfie check on, verified members stay trusted');
update public.app_settings set selfie_verification_required = false;
