-- Transactional emails (board T29): an outbox filled by triggers and drained by the
-- `send-emails` Edge Function, which pg_cron calls every minute. The function renders neutral
-- texts (no app name, no names, no message content) and sends them through the mail provider.
--
--   kind               to whom                          opt-out
--   welcome            a new account                    no (account email)
--   request_received   the listing owner                yes (email_preferences)
--   credits_purchased  the buyer (receipt)              no
--   deletion_warning   an inactive account (D5)         no  (from the retention queue, 20261223)
--   account_deleted    the former account               no  (address kept only in the outbox row)
--   account_suspended  the suspended account            no
--   listing_paused     the owner, when someone else     no
--                      paused or hid her listing
--
-- Triggers only insert rows; nothing here makes HTTP calls. Rows are checked again at send time.

create type public.email_kind as enum (
  'welcome', 'request_received', 'credits_purchased', 'deletion_warning',
  'account_deleted', 'account_suspended', 'listing_paused'
);

-- Her email settings: the language for emails and the one opt-out (new requests).
-- unsubscribe_token is the secret in the one-click unsubscribe link of optional emails.
create table public.email_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  locale text not null default 'uk' check (locale in ('uk', 'en')),
  request_emails boolean not null default true,
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
alter table public.email_preferences enable row level security;
revoke all on public.email_preferences from anon, authenticated;

create table public.email_outbox (
  id bigint generated always as identity primary key,
  -- null once the account is gone (account_deleted keeps the address in to_email instead).
  user_id uuid,
  to_email text check (to_email is null or char_length(to_email) <= 320),
  kind public.email_kind not null,
  ref_id uuid,
  data jsonb not null default '{}',
  send_after timestamptz not null default now(),
  attempts integer not null default 0,
  locked_until timestamptz,
  sent_at timestamptz,
  skipped boolean not null default false,
  created_at timestamptz not null default now(),
  check (user_id is not null or to_email is not null)
);
-- One email per event.
create unique index email_outbox_once on public.email_outbox (kind, coalesce(user_id::text, to_email), coalesce(ref_id, '00000000-0000-0000-0000-000000000000'));
create index email_outbox_due on public.email_outbox (send_after) where sent_at is null;
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Queueing
-- ---------------------------------------------------------------------------

create function public.enqueue_email(
  p_user uuid, p_kind public.email_kind, p_ref uuid default null, p_data jsonb default '{}',
  p_to_email text default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.email_outbox (user_id, kind, ref_id, data, to_email)
  values (p_user, p_kind, p_ref, coalesce(p_data, '{}'), p_to_email)
  on conflict do nothing;
$$;

create function public.email_on_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.enqueue_email(new.id, 'welcome');
  elsif new.is_suspended and not old.is_suspended then
    -- ref: one email per suspension (a lifted and repeated suspension mails again).
    perform public.enqueue_email(new.id, 'account_suspended', gen_random_uuid());
  end if;
  return null;
end $$;
create trigger profiles_email after insert or update of is_suspended on public.profiles
  for each row execute function public.email_on_profile();

create function public.email_on_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.enqueue_email(new.owner_id, 'request_received', new.id);
  return null;
end $$;
create trigger connection_requests_email after insert on public.connection_requests
  for each row execute function public.email_on_request();

create function public.email_on_purchase() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.reason = 'purchase' and new.delta > 0 then
    perform public.enqueue_email(new.user_id, 'credits_purchased', coalesce(new.ref_id, gen_random_uuid()),
      jsonb_build_object('credits', new.delta, 'at', new.created_at));
  end if;
  return null;
end $$;
create trigger credit_ledger_email after insert on public.credit_ledger
  for each row execute function public.email_on_purchase();

-- Paused or hidden by someone other than the owner (a moderator, a suspension, the system).
create function public.email_on_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'active' and new.status in ('paused', 'hidden')
     and auth.uid() is distinct from new.owner_id then
    perform public.enqueue_email(new.owner_id, 'listing_paused', gen_random_uuid());
  end if;
  return null;
end $$;
create trigger listings_email after update of status on public.listings
  for each row execute function public.email_on_listing();

-- Deleting the account: confirm to the address she had. It is kept only in this row and goes
-- with it (rows are pruned 7 days after sending, and within 3 days if never sent; see prune_email_outbox).
create function public.email_on_user_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.email is not null then
    perform public.enqueue_email(null, 'account_deleted', old.id,
      jsonb_build_object('locale', coalesce((select p.locale from public.email_preferences p where p.user_id = old.id), 'uk')),
      lower(old.email));
  end if;
  -- Anything else queued for her is moot.
  delete from public.email_outbox where user_id = old.id and sent_at is null;
  return old;
end $$;
create trigger auth_users_email before delete on auth.users
  for each row execute function public.email_on_user_deleted();

-- ---------------------------------------------------------------------------
-- Her settings (the app)
-- ---------------------------------------------------------------------------

create function public.my_email_settings() returns table (locale text, request_emails boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(p.locale, 'uk'), coalesce(p.request_emails, true)
  from (select auth.uid() as id) me
  left join public.email_preferences p on p.user_id = me.id
  where me.id is not null;
$$;

create function public.set_email_settings(p_locale text default null, p_request_emails boolean default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if p_locale is not null and p_locale not in ('uk', 'en') then
    raise exception 'invalid_locale' using errcode = '22023';
  end if;
  insert into public.email_preferences (user_id, locale, request_emails)
  values (auth.uid(), coalesce(p_locale, 'uk'), coalesce(p_request_emails, true))
  on conflict (user_id) do update set
    locale = coalesce(p_locale, email_preferences.locale),
    request_emails = coalesce(p_request_emails, email_preferences.request_emails),
    updated_at = now();
  if p_request_emails is false then
    update public.email_outbox set sent_at = now(), skipped = true
    where user_id = auth.uid() and kind = 'request_received' and sent_at is null;
  end if;
end $$;

-- One-click unsubscribe from optional emails (the link in their footer and List-Unsubscribe).
-- Answers the same for an unknown token.
create function public.unsubscribe_emails(p_token uuid) returns void
language sql security definer set search_path = '' as $$
  update public.email_preferences set request_emails = false, updated_at = now()
  where unsubscribe_token = p_token;
$$;

-- ---------------------------------------------------------------------------
-- Sending (service role only, used by the `send-emails` Edge Function)
-- ---------------------------------------------------------------------------

create function public.email_max_attempts() returns integer
language sql immutable set search_path = '' as $$ select 5 $$;

-- Is the email still right to send now? Things change between queueing and sending.
create function public.email_deliverable(o public.email_outbox) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  prof public.profiles;
begin
  if o.kind = 'account_deleted' then
    return o.to_email is not null;
  end if;
  select * into prof from public.profiles where id = o.user_id;
  if not found or (select u.email from auth.users u where u.id = o.user_id) is null then
    return false;
  end if;

  return case o.kind
    when 'request_received' then
      not prof.is_suspended
      and coalesce((select p.request_emails from public.email_preferences p where p.user_id = o.user_id), true)
      and exists (
        select 1 from public.connection_requests r
        join public.profiles s on s.id = r.requester_id
        where r.id = o.ref_id and r.status = 'pending' and not s.is_suspended
          and not public.is_blocked_between(r.owner_id, r.requester_id))
    when 'account_suspended' then prof.is_suspended
    when 'deletion_warning' then exists (
      select 1 from public.inactivity_warnings w
      where w.user_id = o.user_id and w.notified_at is null and prof.last_active_at <= w.warned_at
        and not public.retention_hold(o.user_id))
    when 'listing_paused' then exists (
      select 1 from public.listings l where l.owner_id = o.user_id and l.status in ('paused', 'hidden'))
    else true
  end;
end $$;

-- The 6-month deletion warning (data retention, 20261223): takes the warnings that still need
-- a notice into the outbox. The grace period starts only when the email really went out
-- (finish_email_batch calls mark_inactivity_notified), so an account never told is never deleted.
create function public.queue_inactivity_notices() returns void
language sql security definer set search_path = '' as $$
  insert into public.email_outbox (user_id, kind)
  select n.user_id, 'deletion_warning' from public.inactivity_notices_due(200) n
  on conflict do nothing;
$$;

-- Claims up to p_limit due rows for 10 minutes (longer than the longest function run) and
-- returns what to send. Rows that are no longer right to send are marked skipped.
create function public.claim_email_batch(p_limit integer default 50)
returns table (id bigint, kind public.email_kind, to_email text, locale text, data jsonb, unsubscribe_token uuid)
language plpgsql security definer set search_path = '' as $$
declare
  r public.email_outbox;
begin
  perform public.queue_inactivity_notices();
  for r in
    select * from public.email_outbox o
    where o.sent_at is null and o.send_after <= now()
      and (o.locked_until is null or o.locked_until < now())
      and o.attempts < public.email_max_attempts()
    order by o.send_after
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    for update skip locked
  loop
    if public.email_deliverable(r) then
      if r.kind = 'deletion_warning' then
        -- The date the email names: the grace period starts when it is sent, seconds from now,
        -- so the real date is never earlier than this one.
        r.data := r.data || jsonb_build_object('delete_after',
          (select now() + make_interval(days => s.retention_grace_days) from public.app_settings s));
      end if;
      update public.email_outbox set locked_until = now() + interval '10 minutes', attempts = attempts + 1, data = r.data
      where email_outbox.id = r.id;
      return query
      select r.id, r.kind,
        coalesce(r.to_email, (select lower(u.email) from auth.users u where u.id = r.user_id)),
        coalesce(r.data ->> 'locale', p.locale, 'uk'),
        r.data,
        case when r.kind = 'request_received' then p.unsubscribe_token end
      from (select 1) x
      left join public.email_preferences p on p.user_id = r.user_id;
    else
      update public.email_outbox set sent_at = now(), skipped = true, locked_until = null where email_outbox.id = r.id;
    end if;
  end loop;
end $$;

-- Retention for the outbox, so no address outlives its use. It runs hourly from its own pg_cron
-- job (it needs neither the provider nor the send-emails function) and after every batch.
--   * sent or skipped rows: 7 days;
--   * rows that used up their attempts: 1 day (time to look at a failure);
--   * account_deleted rows that were never sent: 3 days, since they hold an erased account's address;
--   * any other unsent row: 30 days (the event no longer matters).
create function public.prune_email_outbox() returns integer
language sql security definer set search_path = '' as $$
  with gone as (
    delete from public.email_outbox o
    where o.sent_at < now() - interval '7 days'
       or (o.sent_at is null and (
            (o.attempts >= public.email_max_attempts() and o.created_at < now() - interval '1 day')
         or (o.kind = 'account_deleted' and o.created_at < now() - interval '3 days')
         or o.created_at < now() - interval '30 days'))
    returning 1
  )
  select count(*)::integer from gone;
$$;

-- Reports a batch: sent rows, and rows to retry later with exponential backoff.
create function public.finish_email_batch(p_sent bigint[], p_retry bigint[]) returns void
language sql security definer set search_path = '' as $$
  update public.email_outbox set sent_at = now(), locked_until = null
  where id = any(coalesce(p_sent, '{}'));
  -- A deletion warning that went out starts the 6-month grace period.
  select public.mark_inactivity_notified(o.user_id, 'email') from public.email_outbox o
  where o.id = any(coalesce(p_sent, '{}')) and o.kind = 'deletion_warning';
  update public.email_outbox
  set locked_until = null, send_after = now() + make_interval(mins => power(2, attempts)::integer)
  where id = any(coalesce(p_retry, '{}')) and sent_at is null;
  select public.prune_email_outbox();
$$;

-- Anything waiting to be sent, for the cron job's cheap check.
create function public.emails_due() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.email_outbox where sent_at is null and send_after <= now()
    and (locked_until is null or locked_until < now()) and attempts < public.email_max_attempts())
    or exists (select 1 from public.inactivity_notices_due(1));
$$;

revoke all on function public.enqueue_email(uuid, public.email_kind, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.email_on_profile() from public, anon, authenticated;
revoke all on function public.email_on_request() from public, anon, authenticated;
revoke all on function public.email_on_purchase() from public, anon, authenticated;
revoke all on function public.email_on_listing() from public, anon, authenticated;
revoke all on function public.email_on_user_deleted() from public, anon, authenticated;
revoke all on function public.my_email_settings() from public, anon, authenticated;
revoke all on function public.set_email_settings(text, boolean) from public, anon, authenticated;
revoke all on function public.unsubscribe_emails(uuid) from public;
revoke all on function public.email_max_attempts() from public, anon, authenticated;
revoke all on function public.email_deliverable(public.email_outbox) from public, anon, authenticated;
revoke all on function public.queue_inactivity_notices() from public, anon, authenticated;
revoke all on function public.claim_email_batch(integer) from public, anon, authenticated;
revoke all on function public.finish_email_batch(bigint[], bigint[]) from public, anon, authenticated;
revoke all on function public.emails_due() from public, anon, authenticated;
revoke all on function public.prune_email_outbox() from public, anon, authenticated;
grant execute on function public.my_email_settings() to authenticated;
grant execute on function public.set_email_settings(text, boolean) to authenticated;
grant execute on function public.unsubscribe_emails(uuid) to anon, authenticated, service_role;
grant execute on function public.enqueue_email(uuid, public.email_kind, uuid, jsonb, text) to service_role;
grant execute on function public.claim_email_batch(integer) to service_role;
grant execute on function public.finish_email_batch(bigint[], bigint[]) to service_role;

-- Prune the outbox hourly wherever pg_cron exists, whether or not mail is configured.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('prune-email-outbox', '17 * * * *', 'select public.prune_email_outbox()');
  end if;
end $$;

-- Run send-emails every minute where pg_cron, pg_net and Vault exist (Supabase), only when
-- something is due. Vault secrets: `project_url` and `send_emails_secret`.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_namespace where nspname = 'vault') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('send-emails', '* * * * *', $job$
      do $run$
      declare
        base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
        secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'send_emails_secret');
      begin
        if base is null or secret is null then
          raise exception 'send-emails: Vault secret project_url or send_emails_secret is missing';
        end if;
        if public.emails_due() then
          perform net.http_post(
            url := base || '/functions/v1/send-emails',
            headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret)
          );
        end if;
      end $run$
    $job$);
  end if;
end $$;
