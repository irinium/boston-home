-- Waitlist for the landing page (landing/), with double opt-in.
--
-- 1. The page posts an address to the `waitlist` Edge Function. The function calls
--    waitlist_request (service role) and, when that says so, mails a confirmation link.
--    The page gets the same answer in every case, so it cannot be used to check who is listed.
-- 2. The link opens landing/manage.html, which calls confirm_waitlist with the secret from the link.
--    Only confirmed addresses ever get the launch email; unconfirmed ones are deleted after 48 hours.
-- 3. The same page (and every later email) offers leave_waitlist, which deletes the address.
--
-- Limits count attempts, never stored rows, so they say nothing about who is on the list:
-- per visitor (a keyed hash of the IP, computed by the function) and per recipient address
-- (one confirmation mail per day), so the form cannot be used to flood someone's inbox.

create table public.waitlist (
  email text primary key
    check (email = lower(email) and char_length(email) <= 254
      and email ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'),
  locale text not null check (locale in ('uk', 'en')),
  -- SHA-256 of the secret in her confirm / remove link. The secret itself is never stored.
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_at timestamptz not null default now(),
  mailed_at timestamptz,
  confirmed_at timestamptz
);
create index waitlist_unconfirmed_idx on public.waitlist (created_at) where confirmed_at is null;

-- Attempt counters per fixed window. `bucket` is 'client:<keyed hash of the visitor's IP>'.
create table public.waitlist_attempts (
  bucket text not null,
  window_start timestamptz not null,
  attempts int not null default 0,
  primary key (bucket, window_start)
);

alter table public.waitlist enable row level security;
alter table public.waitlist_attempts enable row level security;
revoke all on public.waitlist, public.waitlist_attempts from public, anon, authenticated;

-- Sign-up attempts one visitor may make per hour.
create function public.waitlist_attempts_per_hour() returns int
  language sql immutable set search_path = '' as $$ select 5 $$;
-- How long a confirmation link works, and how long an unconfirmed address is kept.
create function public.waitlist_confirm_window() returns interval
  language sql immutable set search_path = '' as $$ select interval '48 hours' $$;
-- At most one confirmation mail to the same address in this time.
create function public.waitlist_mail_gap() returns interval
  language sql immutable set search_path = '' as $$ select interval '24 hours' $$;

-- Counts one attempt in `bucket` for the current window and returns the new count.
create function public.waitlist_count_attempt(p_bucket text, p_window interval) returns int
  language sql volatile set search_path = '' as $$
    insert into public.waitlist_attempts as a (bucket, window_start, attempts)
    values (p_bucket, date_bin(p_window, now(), timestamptz '2000-01-01'), 1)
    on conflict (bucket, window_start) do update set attempts = a.attempts + 1
    returning attempts
  $$;

-- Deletes unconfirmed addresses past the confirm window and old attempt counters.
create function public.prune_waitlist() returns void
  language sql volatile security definer set search_path = '' as $$
    delete from public.waitlist where confirmed_at is null and created_at < now() - public.waitlist_confirm_window();
    delete from public.waitlist_attempts where window_start < now() - interval '2 days';
  $$;

-- Records a sign-up attempt. Returns true when the function should mail a confirmation link
-- carrying the secret whose hash is p_token_hash; false when nothing is sent (already confirmed,
-- or a link went to this address less than a day ago). Raises waitlist_busy when this visitor
-- made too many attempts. Service role only: the Edge Function computes p_client.
create function public.waitlist_request(p_email text, p_locale text, p_client text, p_token_hash bytea)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_row public.waitlist;
begin
  if char_length(v_email) > 254
     or v_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if p_locale is null or p_locale not in ('uk', 'en') then
    raise exception 'invalid_locale' using errcode = '22023';
  end if;
  if coalesce(p_client, '') = '' or p_token_hash is null or octet_length(p_token_hash) <> 32 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  -- Counted before anything about the address is looked at, whatever happens next.
  if public.waitlist_count_attempt('client:' || p_client, interval '1 hour') > public.waitlist_attempts_per_hour() then
    raise exception 'waitlist_busy' using errcode = '53400';
  end if;

  perform public.prune_waitlist();

  select * into v_row from public.waitlist where email = v_email for update;
  if not found then
    insert into public.waitlist (email, locale, token_hash, mailed_at)
    values (v_email, p_locale, p_token_hash, now());
    return true;
  end if;

  if v_row.confirmed_at is not null
     or (v_row.mailed_at is not null and v_row.mailed_at > now() - public.waitlist_mail_gap()) then
    return false;
  end if;

  -- Unconfirmed and not mailed recently: a fresh link (the old one stops working).
  update public.waitlist
  set locale = p_locale, token_hash = p_token_hash, mailed_at = now(), created_at = now()
  where email = v_email;
  return true;
end $$;

-- The confirmation mail could not be sent: allow another try right away.
create function public.waitlist_mail_failed(p_token_hash bytea) returns void
  language sql volatile security definer set search_path = '' as $$
    update public.waitlist set mailed_at = null where token_hash = p_token_hash and confirmed_at is null
  $$;

-- Confirms the address behind the link. Returns false for an unknown or expired link.
create function public.confirm_waitlist(p_token text) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_found boolean;
begin
  if p_token is null or char_length(p_token) not between 32 and 128 then
    return false;
  end if;
  update public.waitlist
  set confirmed_at = coalesce(confirmed_at, now())
  where token_hash = sha256(convert_to(p_token, 'UTF8'))
    and (confirmed_at is not null or created_at > now() - public.waitlist_confirm_window())
  returning true into v_found;
  return coalesce(v_found, false);
end $$;

-- Deletes the address behind the link. Answers the same whether or not it existed.
create function public.leave_waitlist(p_token text) returns void
  language sql volatile security definer set search_path = '' as $$
    delete from public.waitlist where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'))
  $$;

-- How many confirmed people wait, per language. For the team only.
create function public.waitlist_size() returns table (locale text, people bigint)
  language sql stable security definer set search_path = '' as $$
    select w.locale, count(*) from public.waitlist w
    where w.confirmed_at is not null group by w.locale order by w.locale
  $$;

revoke all on function public.waitlist_attempts_per_hour() from public, anon, authenticated;
revoke all on function public.waitlist_confirm_window() from public, anon, authenticated;
revoke all on function public.waitlist_mail_gap() from public, anon, authenticated;
revoke all on function public.waitlist_count_attempt(text, interval) from public, anon, authenticated;
revoke all on function public.prune_waitlist() from public, anon, authenticated;
revoke all on function public.waitlist_request(text, text, text, bytea) from public, anon, authenticated;
revoke all on function public.waitlist_mail_failed(bytea) from public, anon, authenticated;
revoke all on function public.confirm_waitlist(text) from public;
revoke all on function public.leave_waitlist(text) from public;
revoke all on function public.waitlist_size() from public, anon, authenticated;
grant execute on function public.waitlist_request(text, text, text, bytea) to service_role;
grant execute on function public.waitlist_mail_failed(bytea) to service_role;
grant execute on function public.prune_waitlist() to service_role;
grant execute on function public.waitlist_size() to service_role;
grant execute on function public.confirm_waitlist(text) to anon, authenticated, service_role;
grant execute on function public.leave_waitlist(text) to anon, authenticated, service_role;

-- Delete unconfirmed addresses every hour where pg_cron exists (Supabase; not the test database).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('prune-waitlist', '20 * * * *', 'select public.prune_waitlist()');
  end if;
end $$;
