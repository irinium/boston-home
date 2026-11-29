-- Linked accounts: the same photo, listing text or device on two accounts, and the moderator decision.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
create function t.linked(p_a text, p_b text, p_kind text) returns public.account_links language sql as $$
  select * from public.account_links
  where user_a = least(('00000000-0000-0000-0000-0000000000' || p_a)::uuid, ('00000000-0000-0000-0000-0000000000' || p_b)::uuid)
    and user_b = greatest(('00000000-0000-0000-0000-0000000000' || p_a)::uuid, ('00000000-0000-0000-0000-0000000000' || p_b)::uuid)
    and kind = p_kind::public.account_link_kind;
$$;
select t.ok((select status = 'open' and evidence->>'distance' = '3' and evidence->>'other_bucket' = 'listing-photos'
  from t.linked('01', '02', 'same_photo')), 'a near-identical photo on two accounts links them');

insert into auth.users (id, created_at)
select ('00000000-0000-0000-0000-0000000000' || n)::uuid, now() from unnest(array['51','52','53']) n;
update public.profiles set display_name = 'Member ' || right(id::text, 2), verification_status = 'verified',
  photo_path = id || '/face.jpg' where right(id::text, 2) in ('51', '52', '53') and id::text like '00000000-0000-0000-0000-0000000000__';
-- They passed the sign-up gate and gave the art. 9 consent (190_community_rules.sql).
insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
select id, 1, true from public.profiles where right(id::text, 2) in ('51', '52', '53') and id::text like '00000000-0000-0000-0000-0000000000__';
insert into public.listing_consents (user_id, policy_version)
select id, 1 from public.profiles where right(id::text, 2) in ('51', '52', '53') and id::text like '00000000-0000-0000-0000-0000000000__';
select t.as_user('00000000-0000-0000-0000-000000000051');
select t.ok(t.err('authenticated', $q$ insert into public.listings (owner_id, status, title, country_code, city, about)
  values (auth.uid(), 'active', 'Room in Gdańsk', 'PL', 'Gdańsk',
  'I am a calm person who works from home, loves cats and long walks by the sea. Looking for a quiet woman to share a flat.') $q$) is null,
  'a member saves a listing');
select t.as_user('00000000-0000-0000-0000-000000000052');
select t.ok(t.err('authenticated', $q$ insert into public.listings (owner_id, status, title, country_code, city, about)
  values (auth.uid(), 'active', 'Flat in Sopot', 'PL', 'Sopot',
  'I am a calm person who works from home, loves cats and long walks by the sea - looking for a quiet woman to share a flat!') $q$) is null,
  'another member saves the same description');
select t.as_user('00000000-0000-0000-0000-000000000053');
select t.err('authenticated', $q$ insert into public.listings (owner_id, status, title, country_code, city, about)
  values (auth.uid(), 'active', 'Room', 'PL', 'Gdynia', 'Looking for a flatmate') $q$);
reset role;
select t.ok((select status = 'open' from t.linked('51', '52', 'same_listing_text')),
  'the same listing description on two accounts links them, ignoring case and punctuation');
update public.listings set about = 'Looking for a flatmate' where owner_id = '00000000-0000-0000-0000-000000000051';
update public.listings set about = 'Looking for a flatmate!' where owner_id = '00000000-0000-0000-0000-000000000052';
select t.ok(not exists (select 1 from public.account_links where '00000000-0000-0000-0000-000000000053' in (user_a, user_b)),
  'short common descriptions do not link accounts');

select t.ok(t.err('service_role', $q$ select public.record_account_link('00000000-0000-0000-0000-000000000052',
  '00000000-0000-0000-0000-000000000051', 'same_device', '{}') $q$) is null, 'the device check-in records a shared device');
select public.record_account_link('00000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000052', 'same_device');
select t.ok((select occurrences = 2 from t.linked('51', '52', 'same_device')), 'repeated evidence counts on the same link');
select public.record_account_link('00000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000051', 'same_device');
select public.record_account_link('00000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000010', 'same_device');
select t.ok(not exists (select 1 from public.account_links where user_a = user_b
    or '00000000-0000-0000-0000-000000000010' in (user_a, user_b)), 'an account never links to itself or to staff');
select t.as_user('00000000-0000-0000-0000-000000000051');
select t.ok(t.err('authenticated', $q$ select public.record_account_link(auth.uid(), '00000000-0000-0000-0000-000000000053', 'same_device') $q$)
  like '%permission denied%', 'members cannot record links');
select t.ok(t.err('authenticated', $q$ select count(*) from public.account_links $q$) like '%permission denied%',
  'members cannot see links');
select t.ok(t.err('authenticated', $q$ select * from public.admin_link_queue() $q$) like '%not_admin%',
  'members cannot read the link queue');
reset role;

create temp table links as select id, user_a, user_b, kind from public.account_links;
grant select on links to authenticated;
create temp table seen_links (id uuid, cursor_created_at text);
grant all on seen_links to authenticated;
select t.as_user('00000000-0000-0000-0000-000000000010');
set role authenticated;
select t.ok((select array_agg(kind::text order by created_at, id) from public.admin_link_queue())
  = array['same_photo', 'same_listing_text', 'same_device'], 'the queue lists open links oldest first');
select t.ok((select a_display_name = 'Member 51' and b_display_name = 'Member 52' and not a_is_suspended
  from public.admin_link_queue() where kind = 'same_device'), 'the queue shows both accounts');
insert into seen_links select id, cursor_created_at from public.admin_link_queue(null, null, 1);
select t.ok((select id from public.admin_link_queue((select cursor_created_at::timestamptz from seen_links),
    (select id from seen_links), 1)) = (select id from links where kind = 'same_listing_text'), 'the queue pages with a cursor');
reset role;

select t.ok(t.err('authenticated', $q$ select public.admin_decide_link((select id from links where kind = 'same_device'), true, '') $q$)
  like '%reason_required%', 'a decision needs a reason');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_link((select id from links where kind = 'same_device'), true,
  'same phone, same photo') $q$) is null, 'a moderator confirms a link');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_link((select id from links where kind = 'same_device'), false,
  'changed my mind') $q$) like '%link_not_open%', 'a decided link cannot be decided again');
select t.ok((select count(*) from public.moderation_log where action = 'confirm_link'
  and target_user_id in ('00000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000052')) = 2,
  'the decision is logged for both accounts');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_link((select id from links where kind = 'same_listing_text'), false,
  'a common template') $q$) is null, 'a moderator dismisses a link');
select public.record_account_link('00000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000052', 'same_listing_text');
select t.ok((select status = 'dismissed' and occurrences = 2 from t.linked('51', '52', 'same_listing_text')),
  'the same evidence does not reopen a dismissed link');
insert into public.account_links (user_a, user_b, kind) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010', 'same_device');
insert into links select id, user_a, user_b, kind from public.account_links where user_b = '00000000-0000-0000-0000-000000000010';
select t.ok(t.err('authenticated', $q$ select public.admin_decide_link(
    (select id from links where user_b = '00000000-0000-0000-0000-000000000010'), false, 'not me') $q$)
  like '%self_moderation%', 'a moderator cannot decide a link to her own account');
select t.ok(t.err('authenticated', $q$ select public.admin_decide_link(gen_random_uuid(), false, 'nothing') $q$)
  like '%link_not_found%', 'an unknown link is reported');
select t.ok(not exists (select 1 from public.profiles where right(id::text, 2) in ('51', '52') and is_suspended),
  'links never suspend anyone');

reset role;
