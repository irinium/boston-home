-- B51: the owner sees who sends a request (incoming_request_senders), and a request needs a message.
-- Own members in their own country (IS); requests ended and listings paused at the end.
reset role;
select t.as_user(null);
select set_config('request.jwt.claims', '', false);

insert into auth.users (id, created_at) values
  ('00000000-0000-0000-0000-0000000051a1', now() - interval '30 days'),  -- owner
  ('00000000-0000-0000-0000-0000000051a2', now() - interval '30 days'),  -- sender with a paused listing
  ('00000000-0000-0000-0000-0000000051a3', now() - interval '30 days');  -- sender with a draft and no approved photo
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  select id, (select community_rules_version from public.app_settings), true
  from public.profiles where id::text like '00000000-0000-0000-0000-0000000051a_';
insert into public.listing_consents (user_id, policy_version)
  select id, 1 from public.profiles where id::text like '00000000-0000-0000-0000-0000000051a_';
update public.profiles set verification_status = 'verified', display_name = 'Sender ' || right(id::text, 1),
  age_band = '35_44', languages = '{uk}', photo_path = id || '/face.jpg'
  where id::text like '00000000-0000-0000-0000-0000000051a_';
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
  select 'profile-photos', photo_path, id, 'approved', now() from public.profiles
  where id in ('00000000-0000-0000-0000-0000000051a1', '00000000-0000-0000-0000-0000000051a2');
insert into public.photo_reviews (bucket_id, path, owner_id, status)
  select 'profile-photos', photo_path, id, 'pending' from public.profiles where id = '00000000-0000-0000-0000-0000000051a3';
insert into public.listings (owner_id, status, title, country_code, city) values
  ('00000000-0000-0000-0000-0000000051a1', 'active', 'B51 owner', 'IS', 'Reykjavik'),
  ('00000000-0000-0000-0000-0000000051a2', 'paused', 'B51 paused', 'IS', 'Akureyri'),
  ('00000000-0000-0000-0000-0000000051a3', 'draft', 'B51 draft', 'IS', 'Selfoss');

-- a message is required
select t.as_user('00000000-0000-0000-0000-0000000051a2');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request(t.lid('00000000-0000-0000-0000-0000000051a1'), '') $q$)
  like '%message_required%', 'an empty message is refused');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request(t.lid('00000000-0000-0000-0000-0000000051a1'), '   Hi there   ') $q$)
  like '%message_required%', 'a message under the minimum after trimming is refused');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request(t.lid('00000000-0000-0000-0000-0000000051a1'),
  'Hello, I like your home') $q$) is null, 'a short real message is enough');
select t.ok(public.request_message_min_length() = 10, 'the minimum is 10 characters, as the app shows');
select t.as_user('00000000-0000-0000-0000-0000000051a3');
select t.err('authenticated', $q$ select public.send_connection_request(t.lid('00000000-0000-0000-0000-0000000051a1'),
  'Hello, I have a cat and a garden') $q$);

-- the owner sees the senders' cards
create temp table b51 (who text, requester text, display_name text, age_band text, photo_path text, city text);
grant all on b51 to authenticated;
select t.as_user('00000000-0000-0000-0000-0000000051a1');
select t.err('authenticated', $q$ insert into b51 select 'owner', right(requester_id::text, 1), display_name, age_band, photo_path, city
  from public.incoming_request_senders() $q$);
select t.ok((select count(*) from b51 where who = 'owner') = 2, 'the owner gets a card for each incoming request');
select t.ok((select display_name = 'Sender 2' and age_band = '35_44' and city = 'Akureyri'
  and photo_path = '00000000-0000-0000-0000-0000000051a2/face.jpg' from b51 where who = 'owner' and requester = '2'),
  'the card has her name, age band, approved photo and the city of her paused listing');
select t.ok((select photo_path is null and city is null from b51 where who = 'owner' and requester = '3'),
  'a photo still under review and the city of a draft listing stay hidden');

select t.as_user('00000000-0000-0000-0000-0000000051a2');
select t.err('authenticated', $q$ insert into b51 select 'sender', right(requester_id::text, 1), display_name, age_band, photo_path, city
  from public.incoming_request_senders() $q$);
select t.ok((select count(*) from b51 where who = 'sender') = 0, 'a sender gets no cards for requests she sent');

reset role;
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000051a1', '00000000-0000-0000-0000-0000000051a3');
select t.as_user('00000000-0000-0000-0000-0000000051a1');
select t.err('authenticated', $q$ insert into b51 select 'blocked', right(requester_id::text, 1), display_name, age_band, photo_path, city
  from public.incoming_request_senders() $q$);
select t.ok((select count(*) from b51 where who = 'blocked' and requester = '3') = 0, 'a blocked sender has no card');
select t.as_user(null);
select t.ok(t.err('anon', $q$ select * from public.incoming_request_senders() $q$) like '%permission denied%',
  'guests cannot call it');

-- T21: a sender who hid her listing in the owner's country does not show her city to that owner
reset role;
update public.listings set hidden_in_countries = '{IS}' where owner_id = '00000000-0000-0000-0000-0000000051a2';
select t.as_user('00000000-0000-0000-0000-0000000051a1');
select t.err('authenticated', $q$ insert into b51 select 'hidden', right(requester_id::text, 1), display_name, age_band, photo_path, city
  from public.incoming_request_senders() $q$);
select t.ok((select city is null from b51 where who = 'hidden' and requester = '2'),
  'the city of a listing hidden in the owner''s country stays hidden');
reset role;
update public.listings set hidden_in_countries = '{}' where owner_id = '00000000-0000-0000-0000-0000000051a2';

reset role;
update public.connection_requests set status = 'withdrawn' where owner_id = '00000000-0000-0000-0000-0000000051a1' and status = 'pending';
update public.listings set status = 'paused' where owner_id::text like '00000000-0000-0000-0000-0000000051a_';

-- a closed request no longer shows the sender's city
select t.as_user('00000000-0000-0000-0000-0000000051a1');
select t.err('authenticated', $q$ insert into b51 select 'closed', right(requester_id::text, 1), display_name, age_band, photo_path, city
  from public.incoming_request_senders() $q$);
select t.ok((select city is null from b51 where who = 'closed' and requester = '2'),
  'after the request is withdrawn the owner no longer sees the sender''s city');
reset role;
