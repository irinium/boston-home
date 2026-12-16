-- Sign-up gate: community rules acceptance (18+), the rules prompt, and the GDPR art. 9 listing consent.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

-- ---------------------------------------------------------------- sign-up gate (community rules)
reset role;
select t.as_user(null);
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1');
update public.profiles set display_name = 'Gita', verification_status = 'verified', photo_path = id || '/face.jpg'
  where id = '00000000-0000-0000-0000-0000000000a1';
create temp table rs (doc jsonb);
grant select, insert, delete on rs to authenticated;

select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.err('authenticated', $q$ insert into rs select public.my_rules_status() $q$);
select t.ok((select (doc ->> 'accepted')::boolean = false and (doc ->> 'current_version')::int = 1 from rs),
  'a new member has not accepted the rules yet');

select t.ok(t.err('authenticated', $q$
  insert into public.listings (owner_id, status, title, country_code, city)
  values ('00000000-0000-0000-0000-0000000000a1', 'active', 'Gita listing', 'CH', 'Bern')
$q$) like '%rules_not_accepted%', 'she cannot publish before accepting the rules');
select t.ok(t.err('authenticated', $q$
  insert into public.listings (owner_id, status, title, country_code, city)
  values ('00000000-0000-0000-0000-0000000000a1', 'draft', 'Gita listing', 'CH', 'Bern')
$q$) is null, 'but she can save a draft');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-000000000001'), 'Hi, let us talk about the home')
$q$) like '%rules_not_accepted%', 'she cannot send a request before accepting the rules');

select t.ok(t.err('authenticated', $q$ select public.accept_community_rules(1, false) $q$) like '%adult_confirmation_required%',
  'accepting needs the 18+ confirmation');
select t.ok(t.err('authenticated', $q$ select public.accept_community_rules(0, true) $q$) like '%rules_outdated%',
  'an app showing other rules cannot accept the current ones');
select t.ok(t.err('authenticated', $q$ insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  values ('00000000-0000-0000-0000-0000000000a1', 1, true) $q$) like '%permission denied%',
  'clients cannot write acceptances directly');
select t.ok(t.err('authenticated', $q$ select public.accept_community_rules(1, true) $q$) is null, 'she accepts the rules');
select t.ok(t.err('authenticated', $q$ select public.accept_community_rules(1, true) $q$) is null, 'accepting twice is harmless');
truncate rs;
select t.err('authenticated', $q$ insert into rs select public.my_rules_status() $q$);
select t.ok((select (doc ->> 'accepted')::boolean and doc ->> 'accepted_at' is not null from rs), 'her status shows the acceptance');
-- Publishing also needs her explicit consent (GDPR art. 9), given on its own.
select t.ok(t.err('authenticated', $q$
  update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-0000000000a1'
$q$) like '%consent_required%', 'accepting the rules is not consent: she cannot publish yet');
truncate rs;
select t.err('authenticated', $q$ insert into rs select public.my_listing_consent() $q$);
select t.ok((select (doc ->> 'given')::boolean = false and (doc ->> 'current_version')::int = 1 from rs),
  'her consent status shows none given');
select t.ok(t.err('authenticated', $q$ select public.give_listing_consent(2) $q$) like '%policy_outdated%',
  'an app showing another policy version cannot record consent');
select t.ok(t.err('authenticated', $q$ insert into public.listing_consents (user_id, policy_version)
  values ('00000000-0000-0000-0000-0000000000a1', 1) $q$) like '%permission denied%',
  'clients cannot write consents directly');
select t.ok(t.err('authenticated', $q$ select public.give_listing_consent(1) $q$) is null, 'she gives her consent');
select t.ok(t.err('authenticated', $q$ select public.give_listing_consent(1) $q$) is null, 'giving it twice is harmless');
truncate rs;
select t.err('authenticated', $q$ insert into rs select public.my_listing_consent() $q$);
select t.ok((select (doc ->> 'given')::boolean and (doc ->> 'policy_version')::int = 1 and doc ->> 'given_at' is not null from rs),
  'her consent status shows the version and time');
select t.ok(t.err('authenticated', $q$
  update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-0000000000a1'
$q$) is null, 'now she can publish');
truncate rs;
select t.err('authenticated', $q$ insert into rs select jsonb_build_object('n', count(*)) from public.rules_acceptances $q$);
select t.ok((select (doc ->> 'n')::int = 1 from rs), 'she sees only her own acceptance');

reset role;
update public.app_settings set community_rules_version = 2;
select t.as_user('00000000-0000-0000-0000-0000000000a1');
truncate rs;
select t.err('authenticated', $q$ insert into rs select public.my_rules_status() $q$);
select t.ok((select (doc ->> 'accepted')::boolean = false and (doc ->> 'current_version')::int = 2 from rs),
  'when the rules change she is asked again');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-000000000001'), 'Hi, let us talk about the home')
$q$) like '%rules_not_accepted%', 'and cannot send requests until she accepts the new version');
select t.ok(t.err('authenticated', $q$ select public.accept_community_rules(1, true) $q$) like '%rules_outdated%',
  'the old version no longer counts');
select t.ok(t.err('authenticated', $q$ select public.accept_community_rules(2, true) $q$) is null, 'she accepts the new version');
select t.ok((select count(*) from public.rules_acceptances where user_id = '00000000-0000-0000-0000-0000000000a1') = 2,
  'and the history keeps both versions');
select t.ok(t.err('authenticated', $q$
  select public.send_connection_request(t.lid('00000000-0000-0000-0000-000000000001'), 'Hi, let us talk about the home')
$q$) is null, 'then she can send a request');

-- Accepting a request and booking a meeting are gated too (after a bump, until she accepts again).
reset role;
insert into public.connection_requests (listing_id, owner_id, requester_id)
  select l.id, l.owner_id, '00000000-0000-0000-0000-000000000002'
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000000a1';
update public.app_settings set community_rules_version = 3;
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests
    where owner_id = auth.uid() and requester_id = '00000000-0000-0000-0000-000000000002'), true)
$q$) like '%rules_not_accepted%', 'she cannot accept a request before accepting the new rules');
select t.ok(t.err('authenticated', $q$
  select public.respond_to_request((select id from public.connection_requests
    where owner_id = auth.uid() and requester_id = '00000000-0000-0000-0000-000000000002'), false)
$q$) is null, 'but she can still decline it');
select t.ok((select status = 'active' from public.listings where owner_id = auth.uid()),
  'her already published listing stays visible');
reset role;
insert into public.connection_requests (listing_id, owner_id, requester_id, status)
  select l.id, l.owner_id, '00000000-0000-0000-0000-0000000000a1', 'accepted'
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-000000000003'
  on conflict do nothing;
insert into public.availability_slots (owner_id, starts_at, ends_at)
  values ('00000000-0000-0000-0000-000000000003', date_trunc('hour', now()) + interval '3 days',
          date_trunc('hour', now()) + interval '3 days 2 hours');
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests
    where requester_id = auth.uid() and owner_id = '00000000-0000-0000-0000-000000000003' and status = 'accepted'),
    date_trunc('hour', now()) + interval '3 days')
$q$) like '%rules_not_accepted%', 'she cannot book a meeting before accepting the new rules');
select t.ok(t.err('authenticated', $q$ select public.accept_community_rules(3, true) $q$) is null, 'she accepts version 3');
select t.ok(t.err('authenticated', $q$
  select public.book_meeting((select id from public.connection_requests
    where requester_id = auth.uid() and owner_id = '00000000-0000-0000-0000-000000000003' and status = 'accepted'),
    date_trunc('hour', now()) + interval '3 days')
$q$) is null, 'then she can book');

reset role;
create temp table rx (doc jsonb);
grant select, insert on rx to service_role;
select t.err('service_role', $q$ insert into rx select public.export_user_data('00000000-0000-0000-0000-0000000000a1') $q$);
select t.ok((select jsonb_array_length(doc -> 'rules_acceptances') = 3
  and (doc #>> '{rules_acceptances,0,adult_confirmed}')::boolean from rx), 'her data export lists every rules acceptance');
select t.ok((select jsonb_array_length(doc -> 'listing_consents') = 1
  and (doc #>> '{listing_consents,0,policy_version}')::int = 1 and doc #> '{listing_consents,0,withdrawn_at}' = 'null'::jsonb from rx),
  'and her consent');
select t.as_user('00000000-0000-0000-0000-0000000000a1');

-- Withdrawing the consent pauses her listing; publishing again needs a new consent.
truncate rs;
select t.err('authenticated', $q$ insert into rs select to_jsonb(public.withdraw_listing_consent()) $q$);
select t.ok((select doc = 'true'::jsonb from rs), 'she withdraws her consent');
select t.ok((select status = 'paused' from public.listings where owner_id = auth.uid()), 'which pauses her listing');
truncate rs;
select t.err('authenticated', $q$ insert into rs select to_jsonb(public.withdraw_listing_consent()) $q$);
select t.ok((select doc = 'false'::jsonb from rs), 'withdrawing again reports nothing in force');
select t.ok(t.err('authenticated', $q$
  update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-0000000000a1'
$q$) like '%consent_required%', 'she cannot publish again without a new consent');
select t.ok(t.err('authenticated', $q$ select public.give_listing_consent(1) $q$) is null
  and t.err('authenticated', $q$
    update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-0000000000a1'
  $q$) is null, 'a new consent lets her publish again');
reset role;
select t.ok((select count(*) = 2 and count(withdrawn_at) = 1 from public.listing_consents
  where user_id = '00000000-0000-0000-0000-0000000000a1'), 'the history keeps the withdrawn consent');
-- A member with an open request to her listing (sent while it was visible).
insert into public.connection_requests (listing_id, owner_id, requester_id, status)
select id, owner_id, '00000000-0000-0000-0000-00000000000b', 'accepted' from public.listings
where owner_id = '00000000-0000-0000-0000-0000000000a1';
-- A listing published before consent existed stays up: editing it needs no consent, only a new publish does.
update public.listing_consents set withdrawn_at = now()
where user_id = '00000000-0000-0000-0000-0000000000a1' and withdrawn_at is null;
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(t.err('authenticated', $q$
  update public.listings set about = 'Still here' where owner_id = '00000000-0000-0000-0000-0000000000a1'
$q$) is null and (select status = 'active' from public.listings where owner_id = auth.uid()),
  'an older listing without consent stays active when she edits it');
reset role;
-- But it is hidden until she gives the consent: from search and the map, from reading the row,
-- and from new requests. A member who already sent her a request still sees it.
create temp table f1l as select id from public.listings where owner_id = '00000000-0000-0000-0000-0000000000a1';
grant select on f1l to authenticated;
create temp table f1seen (n bigint);
grant select, insert, delete on f1seen to authenticated;
-- Whether the current user can open her listing. Other members read a listing only through
-- listing_detail (the table is owner-only, T27), which applies the same visibility rules.
create function pg_temp.f1_visible() returns bigint language plpgsql as $$
begin
  delete from f1seen;
  perform t.err('authenticated', $q$ insert into f1seen select count(*) from public.listing_detail((select id from f1l)) $q$);
  return (select n from f1seen);
end $$;
select t.ok(not exists (select 1 from public.visible_listings(null) v where (v.listing).id = (select id from f1l)),
  'search and the map leave out a listing whose owner has no consent');
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(pg_temp.f1_visible() = 0, 'members cannot read its row');
select t.ok(t.err('authenticated', $q$ select public.send_connection_request((select id from f1l), 'Hi, let us talk about the home') $q$)
  like '%listing_unavailable%', 'nor send it a request');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(pg_temp.f1_visible() = 1, 'a member who already sent her a request still reads it');
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(pg_temp.f1_visible() = 1, 'and so does she');
select t.ok(t.err('authenticated', $q$ select public.give_listing_consent(1) $q$) is null, 'she gives the consent');
reset role;
select t.ok(exists (select 1 from public.visible_listings(null) v where (v.listing).id = (select id from f1l)),
  'which shows her listing in search again');
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(pg_temp.f1_visible() = 1, 'and to members');
reset role;
delete from public.connection_requests where listing_id = (select id from f1l) and requester_id = '00000000-0000-0000-0000-00000000000b';
-- The consent sits next to the owner's request rules in listing_visible_to: both must hold.
update public.listings set requests_verified_only = true where id = (select id from f1l);
update public.profiles set verification_status = 'pending' where id = '00000000-0000-0000-0000-000000000001';
select t.ok(not public.listing_visible_to('00000000-0000-0000-0000-000000000001', (select l from public.listings l where l.id = (select id from f1l))),
  'with a consent in force, her request rules still hide the listing from members who do not qualify');
update public.profiles set verification_status = 'verified' where id = '00000000-0000-0000-0000-000000000001';
select t.ok(public.listing_visible_to('00000000-0000-0000-0000-000000000001', (select l from public.listings l where l.id = (select id from f1l))),
  'and show it to those who do');
update public.listings set requests_verified_only = false where id = (select id from f1l);
select t.ok(t.err('anon', $q$ select public.give_listing_consent(1) $q$) like '%permission denied%'
  and t.err('anon', $q$ select public.withdraw_listing_consent() $q$) like '%permission denied%',
  'guests cannot give or withdraw consent');
select t.as_user('00000000-0000-0000-0000-0000000000a1');

select t.ok(t.err('anon', $q$ select public.accept_community_rules(2, true) $q$) like '%permission denied%',
  'guests cannot accept rules');
select t.ok(t.err('authenticated', $q$ select public.has_accepted_rules('00000000-0000-0000-0000-00000000000a') $q$)
  like '%permission denied%', 'clients cannot probe other members');
reset role;
-- Service-role writes are not gated (moderation, migrations, fixtures).
update public.app_settings set community_rules_version = 1;

