-- Device integrity, rate limits and device bans: challenges, App Attest keys, checks and ban exemptions.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
-- ---------------------------------------------------------------- device integrity (T19)
select t.ok(t.err('authenticated', 'select public.issue_device_challenge(''00000000-0000-0000-0000-00000000000a'')') like '%permission denied%',
  'clients cannot issue device challenges');
select t.ok(t.err('authenticated', 'select * from public.device_keys') like '%permission denied%',
  'clients cannot read device keys');
select t.ok(t.err('authenticated', 'select public.hit_rate_limit(''x'', 1, 60)') like '%permission denied%',
  'clients cannot touch rate limits');

create temp table ch as select public.issue_device_challenge('00000000-0000-0000-0000-00000000000a') as c;
select t.ok((select length(c) from ch) = 64, 'a challenge is 64 hex digits');
select t.ok(public.issue_device_challenge('00000000-0000-0000-0000-00000000000a') <> (select c from ch), 'challenges differ');
select t.ok(not public.consume_device_challenge('00000000-0000-0000-0000-00000000000b', (select c from ch)),
  'a challenge cannot be used by another account');
select t.ok(public.consume_device_challenge('00000000-0000-0000-0000-00000000000a', (select c from ch)),
  'a challenge works once for its account');
select t.ok(not public.consume_device_challenge('00000000-0000-0000-0000-00000000000a', (select c from ch)),
  'and never twice');
update public.device_challenges set used_at = null, expires_at = now() - interval '1 second' where challenge = (select c from ch);
select t.ok(not public.consume_device_challenge('00000000-0000-0000-0000-00000000000a', (select c from ch)),
  'an expired challenge is refused');

select t.ok(public.register_device_key('00000000-0000-0000-0000-00000000000a', 'key-a', '\x01', 'production'),
  'an attested key is registered');
select t.ok(public.register_device_key('00000000-0000-0000-0000-00000000000a', 'key-a', '\x01', 'production'),
  'registering it again is harmless');
-- The same-device link (T30): use the real account_links when it is installed, else a stand-in.
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'record_account_link') then
    create type public.account_link_kind as enum ('same_device');
    create table t.links (a uuid, b uuid, kind text, evidence jsonb);
    create function public.record_account_link(p_user uuid, p_other uuid, p_kind public.account_link_kind, p_evidence jsonb default '{}')
    returns void language sql as $f$ insert into t.links values (p_user, p_other, p_kind::text, p_evidence) $f$;
  end if;
end $$;
select t.ok(not public.register_device_key('00000000-0000-0000-0000-00000000000b', 'key-a', '\x02', 'production'),
  'the same key under another account is refused');
do $$
declare
  linked boolean;
begin
  if to_regclass('public.account_links') is not null then
    execute $q$ select exists (select 1 from public.account_links where kind::text = 'same_device'
      and '00000000-0000-0000-0000-00000000000a' in (user_a, user_b) and '00000000-0000-0000-0000-00000000000b' in (user_a, user_b)) $q$
      into linked;
  else
    execute $q$ select exists (select 1 from t.links where a = '00000000-0000-0000-0000-00000000000b'
      and b = '00000000-0000-0000-0000-00000000000a' and kind = 'same_device' and evidence = '{"source": "app_attest"}') $q$
      into linked;
  end if;
  perform t.ok(linked, 'and the two accounts are linked as the same device');
  -- Leave no link behind for the moderation queue tests.
  if to_regclass('public.account_links') is not null then
    execute $q$ delete from public.account_links where kind::text = 'same_device' $q$;
  end if;
end $$;
select t.ok((select public_key from public.device_key('00000000-0000-0000-0000-00000000000a', 'key-a')) = '\x01',
  'the owner reads her key');
select t.ok(not exists (select 1 from public.device_key('00000000-0000-0000-0000-00000000000b', 'key-a')),
  'another account does not');
select t.ok(public.advance_device_key('00000000-0000-0000-0000-00000000000a', 'key-a', 1), 'a higher counter is accepted');
select t.ok(not public.advance_device_key('00000000-0000-0000-0000-00000000000a', 'key-a', 1), 'a replayed counter is refused');

select t.ok(not public.has_recent_device_check('00000000-0000-0000-0000-00000000000a', 3600), 'no check yet');
select public.record_device_check('00000000-0000-0000-0000-00000000000a', 'ios', false, 'signature');
select t.ok(not public.has_recent_device_check('00000000-0000-0000-0000-00000000000a', 3600), 'a failed check does not count');
select public.record_device_check('00000000-0000-0000-0000-00000000000a', 'ios', true, 'ok');
select t.ok(public.has_recent_device_check('00000000-0000-0000-0000-00000000000a', 3600), 'a passed check counts');
update public.device_checks set checked_at = now() - interval '2 hours';
select t.ok(not public.has_recent_device_check('00000000-0000-0000-0000-00000000000a', 3600), 'until it gets old');

select t.ok(public.hit_rate_limit('test:a', 2, 60) and public.hit_rate_limit('test:a', 2, 60), 'hits within the limit pass');
select t.ok(not public.hit_rate_limit('test:a', 2, 60), 'the next hit in the window is refused');
select t.ok(public.hit_rate_limit('test:b', 2, 60), 'buckets are independent');
update public.rate_limit_hits set window_start = window_start - interval '1 minute' where bucket = 'test:a';
select t.ok(public.hit_rate_limit('test:a', 2, 60), 'a new window starts fresh');

-- Earlier tests lifted suspensions of this account; start from a clean state.
delete from public.device_ban_exemptions where user_id = '00000000-0000-0000-0000-000000000001';
select t.ok((select not is_suspended and not exempt and not bans_device from public.device_ban_state('00000000-0000-0000-0000-000000000001')),
  'ban state of an ordinary account');
select t.ok(public.suspend_for_device_ban('00000000-0000-0000-0000-000000000001'), 'a banned device suspends the account');
select t.ok((select suspended_reason from public.profiles where id = '00000000-0000-0000-0000-000000000001') = 'device ban',
  'with the reason');
select t.ok(not public.suspend_for_device_ban('00000000-0000-0000-0000-000000000001'), 'an already suspended account is left alone');
select t.ok((select is_suspended and not bans_device from public.device_ban_state('00000000-0000-0000-0000-000000000001')),
  'a suspension caused by a banned device does not ban further devices');

-- A moderator lifts the suspension: the lift holds against the banned device.
update public.profiles set is_suspended = false, suspended_reason = null where id = '00000000-0000-0000-0000-000000000001';
select t.ok((select exempt from public.device_ban_state('00000000-0000-0000-0000-000000000001')),
  'lifting a suspension exempts the account from device bans in the same update');
select t.ok(not public.suspend_for_device_ban('00000000-0000-0000-0000-000000000001'),
  'so the next check-in from the banned device does not suspend her again');
select t.ok(not public.suspend_for_device_ban('00000000-0000-0000-0000-000000000001'),
  'nor the one after (the exemption is not used up)');

-- Which suspensions ban a device.
update public.profiles set is_suspended = true, suspended_reason = 'auto: report 1' where id = '00000000-0000-0000-0000-000000000001';
select t.ok((select is_suspended and not exempt and not bans_device from public.device_ban_state('00000000-0000-0000-0000-000000000001')),
  'a new suspension ends the exemption, and an automatic one does not ban the device');
update public.profiles set suspended_reason = 'threats, confirmed by moderator' where id = '00000000-0000-0000-0000-000000000001';
select t.ok((select bans_device from public.device_ban_state('00000000-0000-0000-0000-000000000001')),
  'a moderator suspension bans the device');
update public.profiles set is_suspended = false, suspended_reason = null where id = '00000000-0000-0000-0000-000000000001';
