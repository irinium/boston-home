-- Who may send me requests (T16): verified only, distance, met in video.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000000f1', now() - interval '30 days'), -- olena: owner in Kyiv
  ('00000000-0000-0000-0000-0000000000f2', now() - interval '30 days'), -- verified, lives in Kyiv
  ('00000000-0000-0000-0000-0000000000f3', now() - interval '30 days'), -- photo only, lives in Kyiv
  ('00000000-0000-0000-0000-0000000000f4', now() - interval '30 days'), -- verified, lives in Lviv
  ('00000000-0000-0000-0000-0000000000f5', now() - interval '30 days'); -- verified, no listing
update public.profiles set display_name = 'Req ' || right(id::text, 1), age_band = '35_44',
  photo_path = id || '/face.jpg', languages = '{uk}',
  verification_status = case when id = '00000000-0000-0000-0000-0000000000f3' then 'unverified' else 'verified' end::public.verification_status
where id::text like '00000000-0000-0000-0000-0000000000f_';
-- They passed the sign-up gate, and listings are shown only while their owner's art. 9 consent
-- is in force (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  select id, 1, true from public.profiles where id::text like '00000000-0000-0000-0000-0000000000f_';
insert into public.listing_consents (user_id, policy_version)
  select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000000f_';
-- The photo-only member is trusted through her own approved profile photo (T24).
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
  values ('profile-photos', '00000000-0000-0000-0000-0000000000f3/face.jpg', '00000000-0000-0000-0000-0000000000f3', 'approved', now());
insert into public.listings (owner_id, status, title, country_code, city, approx_lat, approx_lng, has_children, children_count)
values
  ('00000000-0000-0000-0000-0000000000f1', 'active', 'Kyiv home', 'UA', 'Kyiv', 50.45, 30.52, false, 0),
  ('00000000-0000-0000-0000-0000000000f2', 'active', 'Home two', 'UA', 'Kyiv', 50.43, 30.50, false, 0),
  ('00000000-0000-0000-0000-0000000000f3', 'active', 'Home three', 'UA', 'Kyiv', 50.43, 30.50, false, 0),
  ('00000000-0000-0000-0000-0000000000f4', 'active', 'Home four', 'UA', 'Lviv', 49.84, 24.03, false, 0);
-- Their points were set long ago (the distance rule ignores points changed in the last 7 days).
update public.listings set point_changed_at = now() - interval '8 days'
where owner_id::text like '00000000-0000-0000-0000-0000000000f_';
create temp table kyiv as select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000f1';
grant select on kyiv to anon, authenticated;
create temp table rc (who text, sees_search boolean, sees_row boolean, request text);
grant all on rc to anon, authenticated;
-- Records what one member gets: Kyiv home in search, the listing screen, and a request attempt.
create function t.probe(p_who text, p_try_request boolean default true) returns void language plpgsql as $$
declare row_visible boolean := false;
begin
  if current_user <> 'anon' then
    -- The listing screen (T27: the table itself is owner-only).
    execute 'select exists (select 1 from public.listing_detail((select id from kyiv)))' into row_visible;
  end if;
  insert into rc values (p_who,
    exists (select 1 from public.search_listings(p_country => 'UA') s where s.id = (select id from kyiv)),
    row_visible,
    case when p_try_request then t.err(current_user::text, format(
      'select public.send_connection_request(%L, %L)', (select id from kyiv), 'Hello, let us talk about the home')) end);
end $$;
grant execute on function t.probe(text, boolean) to anon, authenticated;
create function t.seen(p_who text) returns rc language sql as $$ select * from rc where who = p_who $$;

select t.as_user('00000000-0000-0000-0000-0000000000f1');
select t.ok(t.err('authenticated', $q$ update public.listings set requests_verified_only = true
  where owner_id = '00000000-0000-0000-0000-0000000000f1' $q$) is null, 'an owner can allow requests from verified members only');
select t.ok(t.err('authenticated', $q$ update public.listings set requests_max_km = 5
  where owner_id = '00000000-0000-0000-0000-0000000000f1' $q$) like '%check%', 'the distance limit is at least 10 km');

select t.as_user(null);
select t.err('anon', $q$ select t.probe('guest', false) $q$);
select t.ok(not (t.seen('guest')).sees_search, 'guests do not see a restricted listing');
select t.as_user('00000000-0000-0000-0000-0000000000f3');
select t.err('authenticated', $q$ select t.probe('photo-only') $q$);
select t.ok(not (t.seen('photo-only')).sees_search and not (t.seen('photo-only')).sees_row,
  'a member who is not verified does not see a verified-only listing in search or in the table');
select t.ok((t.seen('photo-only')).request like '%listing_unavailable%',
  'and cannot send it a request, with the same error as for a missing listing');
select t.as_user('00000000-0000-0000-0000-0000000000f2');
select t.err('authenticated', $q$ select t.probe('verified', false) $q$);
select t.ok((t.seen('verified')).sees_search and (t.seen('verified')).sees_row, 'a verified member sees it');
truncate rc;

reset role;
update public.listings set requests_verified_only = false, requests_max_km = 50 where id = (select id from kyiv);
select t.as_user('00000000-0000-0000-0000-0000000000f4');
select t.err('authenticated', $q$ select t.probe('lviv') $q$);
select t.ok(not (t.seen('lviv')).sees_search and (t.seen('lviv')).request like '%listing_unavailable%',
  'a member whose listing is farther than the limit neither sees nor reaches it');
select t.as_user('00000000-0000-0000-0000-0000000000f5');
select t.err('authenticated', $q$ select t.probe('no-point', false) $q$);
select t.ok(not (t.seen('no-point')).sees_search, 'a member without a listing point does not qualify for a distance limit');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request((select id from kyiv), repeat('x', 301)) $q$)
  like '%listing_unavailable%', 'a member who does not qualify gets listing_unavailable even for a too long message');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request((select id from kyiv), 'call +380 67 123 45 67') $q$)
  like '%listing_unavailable%', 'and for a message with contacts, so she cannot tell the listing exists');
-- Moving her own listing next to the owner does not qualify her: the new point needs 7 days.
select t.as_user('00000000-0000-0000-0000-0000000000f4');
select t.ok(t.err('authenticated', $q$ update public.listings set approx_lat = 50.44, approx_lng = 30.51
  where owner_id = '00000000-0000-0000-0000-0000000000f4' $q$) is null, 'a member may move her listing');
select t.err('authenticated', $q$ select t.probe('lviv-moved', false) $q$);
select t.ok(not (t.seen('lviv-moved')).sees_search, 'but a point changed in the last 7 days does not count for the distance');
select t.ok(t.err('authenticated', $q$ update public.listings set point_changed_at = now() - interval '30 days'
  where owner_id = '00000000-0000-0000-0000-0000000000f4' $q$) like '%permission denied%', 'clients cannot backdate the point');
reset role;
update public.listings set status = 'draft', point_changed_at = now() - interval '30 days'
where owner_id = '00000000-0000-0000-0000-0000000000f4';
select t.as_user('00000000-0000-0000-0000-0000000000f4');
select t.err('authenticated', $q$ select t.probe('lviv-draft', false) $q$);
select t.ok(not (t.seen('lviv-draft')).sees_search, 'and a draft listing does not count at all');
reset role;
update public.listings set status = 'active', approx_lat = 49.84, approx_lng = 24.03 where owner_id = '00000000-0000-0000-0000-0000000000f4';
update public.listings set point_changed_at = now() - interval '8 days' where owner_id = '00000000-0000-0000-0000-0000000000f4';
select t.as_user('00000000-0000-0000-0000-0000000000f3');
select t.err('authenticated', $q$ select t.probe('near') $q$);
select t.ok((t.seen('near')).sees_search and (t.seen('near')).request is null, 'a member within the limit can send a request');
truncate rc;

reset role;
update public.listings set requests_max_km = null, requests_met_only = true where id = (select id from kyiv);
select t.as_user('00000000-0000-0000-0000-0000000000f3');
select t.err('authenticated', $q$ select t.probe('requested', false) $q$);
select t.ok(not (t.seen('requested')).sees_search and (t.seen('requested')).sees_row,
  'a member who already sent a request keeps the listing row after the owner tightens the rule');
reset role;
update public.connection_requests set status = 'declined'
where listing_id = (select id from kyiv) and requester_id = '00000000-0000-0000-0000-0000000000f3';
select t.as_user('00000000-0000-0000-0000-0000000000f3');
select t.err('authenticated', $q$ select t.probe('declined', false) $q$);
select t.ok(not (t.seen('declined')).sees_row, 'once her request is declined, the listing row is hidden from her too');
select t.as_user('00000000-0000-0000-0000-0000000000f2');
select t.err('authenticated', $q$ select t.probe('not-met') $q$);
select t.ok(not (t.seen('not-met')).sees_search and (t.seen('not-met')).request like '%listing_unavailable%',
  'met-in-video only: a member who has not met anyone in video does not qualify');
truncate rc;

reset role;
with r as (
  insert into public.connection_requests (listing_id, owner_id, requester_id, status)
  select id, owner_id, '00000000-0000-0000-0000-0000000000f2', 'accepted' from public.listings
  where owner_id = '00000000-0000-0000-0000-0000000000d2' returning id, owner_id
)
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, status)
select id, owner_id, '00000000-0000-0000-0000-0000000000f2', now() - interval '2 days', now() - interval '2 days' + interval '1 hour', 'completed' from r;
create temp table met_m as select id from public.meetings where requester_id = '00000000-0000-0000-0000-0000000000f2';
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000f2'),
  'a completed meeting does not give the met-in-video badge unless both joined the call (D1)');
insert into public.meeting_attendance (meeting_id, user_id, joined_at)
  select id, '00000000-0000-0000-0000-0000000000f2', now() - interval '2 days' from met_m;
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000f2'), 'nor when only she joined');
insert into public.meeting_attendance (meeting_id, user_id, joined_at)
  select id, '00000000-0000-0000-0000-0000000000d2', now() - interval '2 days' from met_m;
select t.ok(public.met_in_video('00000000-0000-0000-0000-0000000000f2'), 'a meeting both women joined gives the met-in-video badge');
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000d2';
select t.ok(not public.met_in_video('00000000-0000-0000-0000-0000000000f2'), 'a meeting with a suspended woman does not count');
update public.profiles set is_suspended = false where id = '00000000-0000-0000-0000-0000000000d2';
select t.as_user('00000000-0000-0000-0000-0000000000f2');
select t.err('authenticated', $q$ select t.probe('met') $q$);
select t.ok((t.seen('met')).sees_search and (t.seen('met')).request is null, 'a member who met someone in video qualifies');
truncate rc;

select t.ok(t.err('authenticated', $q$ select public.request_policy_allows('00000000-0000-0000-0000-0000000000f3',
  (select l from public.listings l where l.id = (select id from kyiv))) $q$) like '%permission denied%',
  'clients cannot test another member against a rule');
select t.ok(t.err('authenticated', $q$ select public.met_in_video('00000000-0000-0000-0000-0000000000f3') $q$)
  like '%permission denied%', 'clients cannot look up another member''s meetings');
