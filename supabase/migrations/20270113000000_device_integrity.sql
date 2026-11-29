-- Device integrity, rate limits and device bans (T19).
-- Everything here is written and read only by Edge Functions with the service role:
-- RLS is on with no policies, and clients have no grants. Nothing personal is stored:
-- an App Attest key is a random device-bound key, not an identifier of the person,
-- and device bans live at Apple (DeviceCheck bits) and Google (Play device recall), not here.

-- ---------------------------------------------------------------- one-time challenges
create table public.device_challenges (
  challenge text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table public.device_challenges enable row level security;
revoke all on public.device_challenges from anon, authenticated;
create index device_challenges_user_idx on public.device_challenges (user_id);
create index device_challenges_expiry_idx on public.device_challenges (expires_at);

-- A fresh random challenge for one check-in, valid for 5 minutes.
create function public.issue_device_challenge(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- Two v4 UUIDs: 244 bits from the server's cryptographic random source, as 64 hex digits.
  c text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  -- Housekeeping: challenges are worthless once expired.
  delete from public.device_challenges where expires_at < now() - interval '1 hour';
  insert into public.device_challenges (challenge, user_id, expires_at)
  values (c, p_user, now() + interval '5 minutes');
  return c;
end $$;

-- Marks a challenge used. True only once, for its own user, before it expires.
create function public.consume_device_challenge(p_user uuid, p_challenge text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.device_challenges set used_at = now()
  where challenge = p_challenge and user_id = p_user and used_at is null and expires_at > now();
  return found;
end $$;

-- ---------------------------------------------------------------- App Attest keys
create table public.device_keys (
  key_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  public_key bytea not null,
  sign_count bigint not null default 0 check (sign_count >= 0),
  environment text not null check (environment in ('development', 'production')),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
alter table public.device_keys enable row level security;
revoke all on public.device_keys from anon, authenticated;
create index device_keys_user_idx on public.device_keys (user_id);

-- Stores a newly attested key. A key belongs to the account that attested it: the same
-- key id under another account is refused (a stolen or shared key), and the two accounts are
-- linked for moderators as 'same_device' (account_links, T30), when that feature is installed.
create function public.register_device_key(p_user uuid, p_key_id text, p_public_key bytea, p_environment text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
begin
  insert into public.device_keys (key_id, user_id, public_key, environment)
  values (p_key_id, p_user, p_public_key, p_environment)
  on conflict (key_id) do nothing;
  select user_id into owner from public.device_keys where key_id = p_key_id;
  if owner = p_user then
    return true;
  end if;
  -- Called dynamically, so this migration does not depend on the order T30 is merged in.
  if exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'record_account_link') then
    execute 'select public.record_account_link($1, $2, $3::public.account_link_kind, $4)'
      using p_user, owner, 'same_device', jsonb_build_object('source', 'app_attest');
  end if;
  return false;
end $$;

create function public.device_key(p_user uuid, p_key_id text)
returns table (public_key bytea, sign_count bigint)
language sql stable security definer set search_path = '' as $$
  select public_key, sign_count from public.device_keys where key_id = p_key_id and user_id = p_user
$$;

-- Accepts an assertion counter only if it moved forward (replayed assertions are refused).
create function public.advance_device_key(p_user uuid, p_key_id text, p_counter bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.device_keys set sign_count = p_counter, last_used_at = now()
  where key_id = p_key_id and user_id = p_user and sign_count < p_counter;
  return found;
end $$;

-- ---------------------------------------------------------------- last verdict per account
create table public.device_checks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  passed boolean not null,
  -- A short machine code such as 'ok', 'signature' or 'device_integrity'; never raw tokens.
  verdict text not null check (length(verdict) <= 64),
  checked_at timestamptz not null default now()
);
alter table public.device_checks enable row level security;
revoke all on public.device_checks from anon, authenticated;

create function public.record_device_check(p_user uuid, p_platform text, p_passed boolean, p_verdict text)
returns void
language sql security definer set search_path = '' as $$
  insert into public.device_checks (user_id, platform, passed, verdict, checked_at)
  values (p_user, p_platform, p_passed, p_verdict, now())
  on conflict (user_id) do update
  set platform = excluded.platform, passed = excluded.passed, verdict = excluded.verdict, checked_at = excluded.checked_at
$$;

create function public.has_recent_device_check(p_user uuid, p_max_age_seconds integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.device_checks
    where user_id = p_user and passed and checked_at > now() - make_interval(secs => p_max_age_seconds)
  )
$$;

-- ---------------------------------------------------------------- rate limits
-- Fixed-window counters keyed by an opaque bucket such as 'meeting-join:<user id>'.
create table public.rate_limit_hits (
  bucket text not null check (length(bucket) <= 200),
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);
alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from anon, authenticated;
create index rate_limit_hits_window_idx on public.rate_limit_hits (window_start);

-- Counts one hit and says whether it is still within the limit. Atomic under concurrency.
create function public.hit_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  if p_limit <= 0 or p_window_seconds <= 0 then
    raise exception 'bad_rate_limit' using errcode = '22023';
  end if;
  insert into public.rate_limit_hits as r (bucket, window_start, hits) values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into n;
  -- Old windows are useless; drop them now and then.
  if random() < 0.01 then
    delete from public.rate_limit_hits where window_start < now() - interval '1 day';
  end if;
  return n <= p_limit;
end $$;

-- ---------------------------------------------------------------- device bans
-- Which suspensions ban a device: those a moderator made. Automatic suspensions ('auto: ...',
-- before anyone has looked) and suspensions caused by a banned device ('device ban') do not
-- mark the device. The bit expires after DEVICE_BAN_MAX_AGE_MONTHS (Edge Function setting).
create function public.suspension_bans_device(p_reason text) returns boolean
language sql immutable set search_path = '' as $$
  select p_reason is not null and p_reason not like 'auto:%' and p_reason <> 'device ban'
$$;

-- Accounts whose suspension a moderator lifted. While the row exists, a banned device neither
-- suspends the account again nor stays banned: her next check-in clears the bit. The row is
-- written by the same update that lifts the suspension (trigger below), so the lift holds
-- whatever path lifted it, and it is removed when the account is suspended again.
create table public.device_ban_exemptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.device_ban_exemptions enable row level security;
revoke all on public.device_ban_exemptions from anon, authenticated;

create function public.track_device_ban_exemption() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.is_suspended and not new.is_suspended then
    insert into public.device_ban_exemptions (user_id) values (new.id)
    on conflict (user_id) do update set created_at = now();
  elsif new.is_suspended and not old.is_suspended then
    delete from public.device_ban_exemptions where user_id = new.id;
  end if;
  return new;
end $$;

create trigger profiles_track_device_ban_exemption after update of is_suspended on public.profiles
  for each row execute function public.track_device_ban_exemption();

create function public.device_ban_state(p_user uuid)
returns table (is_suspended boolean, exempt boolean, bans_device boolean)
language sql stable security definer set search_path = '' as $$
  select p.is_suspended,
    exists (select 1 from public.device_ban_exemptions e where e.user_id = p.id),
    p.is_suspended and public.suspension_bans_device(p.suspended_reason)
  from public.profiles p where p.id = p_user
$$;

-- Suspends an account that signed in on a banned device. Never touches an exempt account.
create function public.suspend_for_device_ban(p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles p set is_suspended = true, suspended_reason = 'device ban'
  where p.id = p_user and not p.is_suspended
    and not exists (select 1 from public.device_ban_exemptions e where e.user_id = p_user);
  return found;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.issue_device_challenge(uuid)',
    'public.consume_device_challenge(uuid, text)',
    'public.register_device_key(uuid, text, bytea, text)',
    'public.device_key(uuid, text)',
    'public.advance_device_key(uuid, text, bigint)',
    'public.record_device_check(uuid, text, boolean, text)',
    'public.has_recent_device_check(uuid, integer)',
    'public.hit_rate_limit(text, integer, integer)',
    'public.device_ban_state(uuid)',
    'public.suspend_for_device_ban(uuid)',
    'public.track_device_ban_exemption()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
