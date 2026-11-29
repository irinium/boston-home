-- Privacy-friendly product analytics (T46).
--
-- Only daily totals per product event are kept, in our own database: no user ids, no device or
-- location data, no third-party SDK or tracker. Triggers count each event as it happens, so the
-- app sends nothing extra. A day is a UTC calendar day. The totals carry no personal data and are
-- not removed when an account is deleted.

create type public.analytics_metric as enum (
  'sign_up',            -- a new account (profile row)
  'listing_published',  -- a listing became active (first publish or republish)
  'request_sent',       -- a connection request was sent
  'request_accepted',   -- a request was accepted
  'meeting_booked',     -- a video meeting was booked
  'meeting_met'         -- a meeting both women joined (D1)
);

create table public.analytics_daily (
  day date not null,
  metric public.analytics_metric not null,
  count integer not null default 0 check (count >= 0),
  primary key (day, metric)
);
-- Read only through admin_analytics: RLS on, no policies, no grants.
alter table public.analytics_daily enable row level security;
revoke all on public.analytics_daily from anon, authenticated;

create function public.count_event(p_metric public.analytics_metric) returns void
language sql security definer set search_path = '' as $$
  insert into public.analytics_daily (day, metric, count)
  values ((now() at time zone 'UTC')::date, p_metric, 1)
  on conflict (day, metric) do update set count = public.analytics_daily.count + 1;
$$;

-- ---------------------------------------------------------------------------
-- Event triggers
-- ---------------------------------------------------------------------------

create function public.count_sign_up() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.count_event('sign_up');
  return null;
end $$;

create trigger profiles_count_sign_up after insert on public.profiles
  for each row execute function public.count_sign_up();

create function public.count_listing_published() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    perform public.count_event('listing_published');
  end if;
  return null;
end $$;

create trigger listings_count_published after insert or update of status on public.listings
  for each row execute function public.count_listing_published();

create function public.count_request_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.count_event('request_sent');
  end if;
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status is distinct from 'accepted') then
    perform public.count_event('request_accepted');
  end if;
  return null;
end $$;

create trigger connection_requests_count_events after insert or update of status on public.connection_requests
  for each row execute function public.count_request_event();

create function public.count_meeting_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.count_event('meeting_booked');
  end if;
  -- 'completed' is set only when both women joined the call (meeting_attendance)
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    perform public.count_event('meeting_met');
  end if;
  return null;
end $$;

create trigger meetings_count_events after insert or update of status on public.meetings
  for each row execute function public.count_meeting_event();

-- ---------------------------------------------------------------------------
-- Admin RPC
-- ---------------------------------------------------------------------------

-- Daily totals between two days (inclusive), at most a year. Days without events have no row.
create function public.admin_analytics(p_from date, p_to date)
returns table (day date, metric public.analytics_metric, count integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
  return query
    select a.day, a.metric, a.count from public.analytics_daily a
    where a.day between p_from and p_to
    order by a.day, a.metric;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.count_event(public.analytics_metric) from public, anon, authenticated;
revoke all on function public.count_sign_up() from public, anon, authenticated;
revoke all on function public.count_listing_published() from public, anon, authenticated;
revoke all on function public.count_request_event() from public, anon, authenticated;
revoke all on function public.count_meeting_event() from public, anon, authenticated;
revoke all on function public.admin_analytics(date, date) from public, anon;
-- admin panel (checks require_admin)
grant execute on function public.admin_analytics(date, date) to authenticated;
