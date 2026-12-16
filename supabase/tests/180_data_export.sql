-- Data export (GDPR art. 15/20): export_user_data allowlists, nothing about other women or moderation internals.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

select set_config('request.jwt.claims', '', false);

-- ---------------------------------------------------------------- data export
reset role;
select t.as_user(null);
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000ea'), ('00000000-0000-0000-0000-0000000000eb');
update public.profiles set display_name = 'Erika', verification_status = 'verified', photo_path = id || '/face.jpg'
  where id = '00000000-0000-0000-0000-0000000000ea';
update public.profiles set display_name = 'Freya Secret', verification_status = 'verified'
  where id = '00000000-0000-0000-0000-0000000000eb';
-- Requests reach only listings whose owner gave the art. 9 consent (190_community_rules.sql).
insert into public.listing_consents (user_id, policy_version)
  values ('00000000-0000-0000-0000-0000000000ea', 1), ('00000000-0000-0000-0000-0000000000eb', 1);
insert into public.listings (owner_id, status, title, country_code, city) values
  ('00000000-0000-0000-0000-0000000000ea', 'draft', 'Erika listing', 'CH', 'Zürich'),
  ('00000000-0000-0000-0000-0000000000eb', 'draft', 'Freya listing', 'CH', 'Basel');
insert into public.connection_requests (listing_id, owner_id, requester_id, message, status)
  select l.id, l.owner_id, '00000000-0000-0000-0000-0000000000eb', 'freya private words', 'accepted'
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000000ea';
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
  select l.id, l.owner_id, '00000000-0000-0000-0000-0000000000ea', 'erika hello'
  from public.listings l where l.owner_id = '00000000-0000-0000-0000-0000000000eb';
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at, video_room_name)
  select r.id, r.owner_id, r.requester_id, now() + interval '2 days', now() + interval '2 days 1 hour', 'bh-export-secret-room'
  from public.connection_requests r where r.owner_id = '00000000-0000-0000-0000-0000000000ea';
insert into public.credit_ledger (user_id, delta, reason) values ('00000000-0000-0000-0000-0000000000ea', 3, 'launch_gift');
insert into public.reports (reporter_id, reported_id, reason, details)
  values ('00000000-0000-0000-0000-0000000000ea', '00000000-0000-0000-0000-0000000000eb', 'other', 'rude');

create temp table ex (doc jsonb);
-- True when the object has exactly these keys (order does not matter).
create function t.has_keys(obj jsonb, expected text[]) returns boolean language sql as
  $$ select array(select jsonb_object_keys(obj)) @> expected and array(select jsonb_object_keys(obj)) <@ expected $$;
grant execute on function t.has_keys(jsonb, text[]) to service_role;
grant select, insert on ex to service_role;

select t.as_user('00000000-0000-0000-0000-0000000000ea');
select t.ok(t.err('authenticated', $q$ select public.export_user_data(auth.uid()) $q$) like '%permission denied%',
  'clients cannot call export_user_data directly');
select t.ok(t.err('anon', $q$ select public.export_user_data('00000000-0000-0000-0000-0000000000ea') $q$) like '%permission denied%',
  'guests cannot call export_user_data');

select t.ok(t.err('service_role', $q$
  insert into ex select public.export_user_data('00000000-0000-0000-0000-0000000000ea')
$q$) is null, 'the service role exports one user');
select t.ok((select doc #>> '{profile,display_name}' from ex) = 'Erika', 'the export has her profile');
select t.ok((select doc #>> '{listing,title}' from ex) = 'Erika listing', 'and her listing');
select t.ok((select t.has_keys(doc -> 'listing', array[
  'about', 'alcohol', 'approx_lat', 'approx_lng', 'chronotype', 'children_age_bands', 'children_count', 'city',
  'country_code', 'created_at', 'diet', 'expenses', 'has_children', 'id', 'living_arrangement', 'looking_for',
  'move_in', 'partner_children', 'partner_pets', 'pet_allergy', 'pets', 'photo_paths', 'published_at', 'relocation',
  'separate_rooms', 'smoking', 'status', 'target_city', 'target_country_code', 'target_lat', 'target_lng',
  'title', 'updated_at', 'work_mode'
]) from ex), 'the listing exports exactly the allowlisted columns');
select t.ok((select t.has_keys(doc -> 'profile', array[
  'account_restricted', 'age_band', 'created_at', 'display_name', 'id', 'languages', 'photo_path',
  'verification_status', 'verified_at'
]) from ex), 'the profile exports exactly the allowlisted columns');
select t.ok((select t.has_keys(doc, array[
  'availability', 'blocked_accounts', 'credits', 'listing', 'listing_consents', 'meetings', 'moderation_notices', 'profile', 'reports_filed',
  'requests_received', 'requests_sent', 'rules_acceptances', 'verifications'
]) from ex), 'the export has exactly the expected sections');
select t.ok((select jsonb_array_length(doc -> 'requests_sent') = 1 and doc #>> '{requests_sent,0,message}' = 'erika hello' from ex),
  'requests she sent, with her own message');
select t.ok((select jsonb_array_length(doc -> 'requests_received') = 1 and not (doc -> 'requests_received' -> 0 ? 'message') from ex),
  'requests she received, without the sender''s message');
select t.ok((select doc #>> '{meetings,0,role}' = 'host' and not (doc -> 'meetings' -> 0 ? 'requester_id') from ex),
  'her meetings, with her role but not the other woman''s id');
select t.ok((select doc #>> '{reports_filed,0,details}' = 'rude' and not (doc -> 'reports_filed' -> 0 ? 'reported_id') from ex),
  'reports she filed, without who was reported');
select t.ok((select (doc ->> 'blocked_accounts')::int = 1 from ex), 'only the number of accounts she blocked');
select t.ok((select (doc #>> '{credits,balance}')::int = 3 and jsonb_array_length(doc #> '{credits,ledger}') = 1 from ex),
  'her credit balance and ledger');
select t.ok((select doc::text not like '%freya private words%' and doc::text not like '%Freya Secret%'
  and doc::text not like '%bh-export-secret-room%' and doc::text not like '%0000000000eb%' from ex),
  'nothing in the export identifies the other woman or the video room');

truncate ex;
select t.ok(t.err('service_role', $q$
  insert into ex select public.export_user_data('00000000-0000-0000-0000-0000000000eb')
$q$) is null, 'the service role exports another user');
select t.ok((select doc #>> '{profile,display_name}' = 'Freya Secret'
  and jsonb_array_length(doc -> 'reports_filed') = 0 and doc::text not like '%erika hello%' from ex),
  'another user''s export holds only her own data');

select t.ok(t.err('service_role', $q$ select public.export_user_data('00000000-0000-0000-0000-0000000000ff') $q$)
  like '%user_not_found%', 'an unknown user is refused');

-- A serious report from someone she was in contact with suspends her at once, and the
-- suspension reason names that report. Her export must not reveal it.
reset role;
insert into public.reports (id, reporter_id, reported_id, reason, details)
  values ('22222222-2222-2222-2222-2222222222b1', '00000000-0000-0000-0000-0000000000ea',
          '00000000-0000-0000-0000-0000000000eb', 'threat', 'scary');
select t.ok((select is_suspended and suspended_reason like '%22222222-2222-2222-2222-2222222222b1%'
  from public.profiles where id = '00000000-0000-0000-0000-0000000000eb'), 'the report auto-suspends her (fixture)');
truncate ex;
select t.err('service_role', $q$ insert into ex select public.export_user_data('00000000-0000-0000-0000-0000000000eb') $q$);
select t.ok((select (doc #>> '{profile,account_restricted}')::boolean and not (doc -> 'profile' ? 'suspended_reason')
  and not (doc -> 'profile' ? 'is_suspended') from ex), 'a suspended woman sees only that her account is restricted');
select t.ok((select doc::text not like '%22222222-2222-2222-2222-2222222222b1%' and doc::text not like '%auto: report%' from ex),
  'and nothing that names the report against her');

insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000ec');
truncate ex;
select t.err('service_role', $q$ insert into ex select public.export_user_data('00000000-0000-0000-0000-0000000000ec') $q$);
select t.ok((select doc -> 'listing' = 'null'::jsonb and doc -> 'meetings' = '[]'::jsonb
  and (doc #>> '{credits,balance}')::int = 0 from ex), 'a new account exports empty lists, not nulls');
reset role;
