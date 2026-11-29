-- B20: booking locks both women, so one woman cannot be double-booked by two bookings at once.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).
-- The race itself needs two sessions; this file checks the rule and that both locks are taken.

reset role;
insert into auth.users (id, created_at)
select ('00000000-0000-0000-0000-0000000000' || n)::uuid, now() - interval '30 days' from unnest(array['e7','e8','e9']) n;
update public.profiles set verification_status = 'verified', display_name = 'Member ' || right(id::text, 2),
  photo_path = id || '/face.jpg', created_at = now() - interval '30 days'
where right(id::text, 2) in ('e7', 'e8', 'e9') and id::text like '00000000-0000-0000-0000-0000000000__';
-- They passed the sign-up gate and gave the art. 9 consent (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where right(id::text, 2) in ('e7', 'e8', 'e9') and id::text like '00000000-0000-0000-0000-0000000000__';
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where right(id::text, 2) in ('e7', 'e8', 'e9') and id::text like '00000000-0000-0000-0000-0000000000__';
insert into public.listings (owner_id, status, title, country_code, city)
select ('00000000-0000-0000-0000-0000000000' || o)::uuid, 'active', 'Listing ' || o, 'PL', 'Kraków' from unnest(array['e7','e8']) o;
insert into public.connection_requests (listing_id, owner_id, requester_id, message, status, responded_at)
select id, owner_id, '00000000-0000-0000-0000-0000000000e9', '', 'accepted', now() from public.listings
where owner_id in ('00000000-0000-0000-0000-0000000000e7', '00000000-0000-0000-0000-0000000000e8');
insert into public.availability_slots (owner_id, starts_at, ends_at)
select ('00000000-0000-0000-0000-0000000000' || o)::uuid,
  date_trunc('day', now()) + interval '3 days 10 hours', date_trunc('day', now()) + interval '3 days 13 hours'
from unnest(array['e7','e8']) o;
create function t.book_with(p_owner text, p_hours interval) returns text language sql as $$
  select t.err('authenticated', format($q$ select public.book_meeting(
    (select id from public.connection_requests where owner_id = %L and requester_id = auth.uid()),
    date_trunc('day', now()) + interval '3 days' + %L::interval) $q$,
    '00000000-0000-0000-0000-0000000000' || p_owner, p_hours));
$$;

select t.as_user('00000000-0000-0000-0000-0000000000e9');
select t.ok(t.book_with('e7', '10 hours') is null, 'she books a meeting with the first owner');
select t.ok(t.book_with('e8', '10 hours 30 minutes') like '%slot_taken%',
  'a meeting with a second owner that overlaps hers is refused');

-- both women are locked before the overlap check (key = hashtext of 'meetings:' and her id)
create function t.holds_meeting_lock(p_user uuid) returns boolean language sql as $$
  select exists (select 1 from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted
      and ((l.classid::bigint << 32) | l.objid::bigint) = hashtext('meetings:' || p_user::text)::bigint);
$$;
begin;
select t.ok(t.book_with('e8', '11 hours') is null, 'a meeting right after the first one is fine');
select t.ok(t.holds_meeting_lock('00000000-0000-0000-0000-0000000000e8')
  and t.holds_meeting_lock('00000000-0000-0000-0000-0000000000e9'),
  'booking holds the lock of the owner and of the requester until it commits');
rollback;

reset role;
