-- Sign-up gate: before she publishes a listing or sends a request, a member confirms she is
-- 18 or older and accepts the community rules (women only, no commerce, no insults, no photos
-- of children's faces). The accepted version is stored here, and when the rules change
-- (`app_settings.community_rules_version` goes up) she is asked again before her next action.

alter table public.app_settings
  add column community_rules_version integer not null default 1 check (community_rules_version > 0);

-- One row per accepted version, so the history shows what she agreed to and when.
create table public.rules_acceptances (
  user_id uuid not null references public.profiles (id) on delete cascade,
  rules_version integer not null check (rules_version > 0),
  adult_confirmed boolean not null check (adult_confirmed),
  accepted_at timestamptz not null default now(),
  primary key (user_id, rules_version)
);
alter table public.rules_acceptances enable row level security;
revoke all on public.rules_acceptances from anon, authenticated;
-- Read-only for her own rows; only accept_community_rules() writes.
grant select on public.rules_acceptances to authenticated;
create policy rules_acceptances_select on public.rules_acceptances for select to authenticated
  using (user_id = auth.uid());

create function public.has_accepted_rules(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rules_acceptances a, public.app_settings s
    where a.user_id = p_user and a.rules_version = s.community_rules_version
  );
$$;

/** What the app needs to decide whether to show the rules screen. */
create function public.my_rules_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'current_version', s.community_rules_version,
    'accepted', public.has_accepted_rules(auth.uid()),
    'accepted_at', (
      select a.accepted_at from public.rules_acceptances a
      where a.user_id = auth.uid() and a.rules_version = s.community_rules_version
    )
  )
  from public.app_settings s;
$$;

-- The app sends the version it showed, so an old app cannot accept rules it never displayed.
create function public.accept_community_rules(p_version integer, p_adult boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_adult is not true then
    raise exception 'adult_confirmation_required' using errcode = '22023';
  end if;
  if p_version is distinct from (select community_rules_version from public.app_settings) then
    raise exception 'rules_outdated' using errcode = '22023';
  end if;
  insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
  values (me, p_version, true)
  on conflict do nothing;
end $$;

-- The gate itself: publishing, sending and accepting requests, and booking meetings all need
-- the caller's acceptance of the current version. Listings that were already active stay
-- visible; their owner is asked before her next action. It applies to client calls only (PostgREST runs them as role
-- `authenticated`, and that setting survives SECURITY DEFINER functions such as
-- send_connection_request); the service role and migrations are not gated.
create function public.is_client_call() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('role', true), '') in ('authenticated', 'anon');
$$;

create function public.guard_rules_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_client_call()
     and new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active')
     and not public.has_accepted_rules(auth.uid()) then
    raise exception 'rules_not_accepted' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger listings_require_rules before insert or update of status on public.listings
  for each row execute function public.guard_rules_listing();

-- Sending (insert) and accepting (pending -> accepted, via respond_to_request) a request.
create function public.guard_rules_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_client_call()
     and (tg_op = 'INSERT' or (new.status = 'accepted' and old.status is distinct from 'accepted'))
     and not public.has_accepted_rules(auth.uid()) then
    raise exception 'rules_not_accepted' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger connection_requests_require_rules before insert or update of status on public.connection_requests
  for each row execute function public.guard_rules_request();

-- Booking a video meeting (book_meeting inserts the row for the caller).
create function public.guard_rules_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_client_call() and not public.has_accepted_rules(auth.uid()) then
    raise exception 'rules_not_accepted' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger meetings_require_rules before insert on public.meetings
  for each row execute function public.guard_rules_meeting();

revoke all on function public.has_accepted_rules(uuid) from public, anon, authenticated;
revoke all on function public.my_rules_status() from public, anon, authenticated;
revoke all on function public.accept_community_rules(integer, boolean) from public, anon, authenticated;
revoke all on function public.is_client_call() from public, anon, authenticated;
revoke all on function public.guard_rules_listing() from public, anon, authenticated;
revoke all on function public.guard_rules_request() from public, anon, authenticated;
revoke all on function public.guard_rules_meeting() from public, anon, authenticated;
grant execute on function public.my_rules_status() to authenticated;
grant execute on function public.accept_community_rules(integer, boolean) to authenticated;
grant execute on function public.has_accepted_rules(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Explicit consent (GDPR art. 9(2)(a)): a listing can reveal her private life, so publishing
-- needs a separate, unticked consent. Each consent is stored with the Privacy Policy version she
-- was shown and the time; withdrawing it pauses her listing. A later policy version does not
-- void a consent that was not withdrawn (the version is kept as the record of what she saw).
-- ---------------------------------------------------------------------------
alter table public.app_settings
  add column privacy_policy_version integer not null default 1 check (privacy_policy_version > 0);

create table public.listing_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  policy_version integer not null check (policy_version > 0),
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  check (withdrawn_at is null or withdrawn_at >= given_at)
);
-- At most one consent in force per member.
create unique index listing_consents_one_active on public.listing_consents (user_id) where withdrawn_at is null;
alter table public.listing_consents enable row level security;
revoke all on public.listing_consents from anon, authenticated;
grant select on public.listing_consents to authenticated;
create policy listing_consents_select on public.listing_consents for select to authenticated
  using (user_id = auth.uid());

create function public.has_listing_consent(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.listing_consents where user_id = p_user and withdrawn_at is null);
$$;

create function public.my_listing_consent() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'current_version', s.privacy_policy_version,
    'given', c.id is not null,
    'given_at', c.given_at,
    'policy_version', c.policy_version
  )
  from public.app_settings s
  left join public.listing_consents c on c.user_id = auth.uid() and c.withdrawn_at is null;
$$;

-- The app sends the policy version it showed, so an old app cannot record consent to a text it
-- never displayed. Giving it again while one is in force changes nothing.
create function public.give_listing_consent(p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_version is distinct from (select privacy_policy_version from public.app_settings) then
    raise exception 'policy_outdated' using errcode = '22023';
  end if;
  insert into public.listing_consents (user_id, policy_version) values (me, p_version)
  on conflict (user_id) where withdrawn_at is null do nothing;
end $$;

-- Withdrawing pauses her active listing (which ends its open requests like a manual pause).
-- Returns whether a consent was in force.
create function public.withdraw_listing_consent() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  withdrawn integer;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.listing_consents set withdrawn_at = now()
  where user_id = me and withdrawn_at is null;
  get diagnostics withdrawn = row_count;
  update public.listings set status = 'paused' where owner_id = me and status = 'active';
  return withdrawn > 0;
end $$;

create function public.guard_consent_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_client_call()
     and new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active')
     and not public.has_listing_consent(auth.uid()) then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  return new;
end $$;

-- Named to fire after listings_require_rules (triggers run in name order), so the rules come first.
create trigger listings_require_rules_consent before insert or update of status on public.listings
  for each row execute function public.guard_consent_listing();

-- Listings published before this migration have no consent on record. Their status is not
-- changed, because a pause would decline her requests and cancel her meetings. Instead a listing
-- whose owner has no consent in force is hidden. listing_visible_to (20270102000000_request_controls)
-- is the single place that decides who may see a listing: visible_listings (search and the map),
-- the listings RLS policy (through listing_open_to_me, which still lets members with a pending or
-- accepted request read it), send_connection_request and the request trigger all call it. So the
-- consent check is added there, next to the owner's request rules. Giving the consent (the editor
-- asks for it on her next save) shows the listing again.
-- A migration that redefines listing_visible_to later must keep both conditions.
create or replace function public.listing_visible_to(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.request_policy_allows(p_viewer, l) and public.has_listing_consent(l.owner_id);
$$;
revoke all on function public.listing_visible_to(uuid, public.listings) from public, anon, authenticated;

revoke all on function public.has_listing_consent(uuid) from public, anon, authenticated;
revoke all on function public.my_listing_consent() from public, anon, authenticated;
revoke all on function public.give_listing_consent(integer) from public, anon, authenticated;
revoke all on function public.withdraw_listing_consent() from public, anon, authenticated;
revoke all on function public.guard_consent_listing() from public, anon, authenticated;
grant execute on function public.my_listing_consent() to authenticated;
grant execute on function public.give_listing_consent(integer) to authenticated;
grant execute on function public.withdraw_listing_consent() to authenticated;
grant execute on function public.has_listing_consent(uuid) to service_role;

-- The acceptances and consents are her personal data, so the export
-- (20261205000000_export_my_data.sql) now includes them. Same function as there, plus the
-- `rules_acceptances` and `listing_consents` sections.
create or replace function public.export_user_data(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'profile', (
      select jsonb_build_object(
        'id', p.id,
        'display_name', p.display_name,
        'age_band', p.age_band,
        'languages', to_jsonb(p.languages),
        'photo_path', p.photo_path,
        'verification_status', p.verification_status,
        'verified_at', p.verified_at,
        'account_restricted', p.is_suspended,
        'created_at', p.created_at
      )
      from public.profiles p where p.id = p_user
    ),
    'listing', (
      select jsonb_build_object(
        'id', l.id,
        'status', l.status,
        'title', l.title,
        'about', l.about,
        'looking_for', l.looking_for,
        'photo_paths', to_jsonb(l.photo_paths),
        'country_code', l.country_code,
        'city', l.city,
        'approx_lat', l.approx_lat,
        'approx_lng', l.approx_lng,
        'target_country_code', l.target_country_code,
        'target_city', l.target_city,
        'target_lat', l.target_lat,
        'target_lng', l.target_lng,
        'has_children', l.has_children,
        'children_count', l.children_count,
        'children_age_bands', to_jsonb(l.children_age_bands),
        'partner_children', l.partner_children,
        'pets', to_jsonb(l.pets),
        'pet_allergy', l.pet_allergy,
        'smoking', l.smoking,
        'alcohol', l.alcohol,
        'diet', l.diet,
        'chronotype', l.chronotype,
        'work_mode', l.work_mode,
        'living_arrangement', l.living_arrangement,
        'relocation', l.relocation,
        'move_in', l.move_in,
        'separate_rooms', l.separate_rooms,
        'expenses', l.expenses,
        'created_at', l.created_at,
        'updated_at', l.updated_at,
        'published_at', l.published_at
      )
      from public.listings l where l.owner_id = p_user
    ),
    'availability', coalesce((
      select jsonb_agg(jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.starts_at)
      from public.availability_slots s where s.owner_id = p_user
    ), '[]'),
    'requests_sent', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'message', r.message, 'status', r.status,
        'created_at', r.created_at, 'responded_at', r.responded_at
      ) order by r.created_at)
      from public.connection_requests r where r.requester_id = p_user
    ), '[]'),
    -- The message of a received request is the sender's own text, so it stays out.
    'requests_received', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'status', r.status, 'created_at', r.created_at, 'responded_at', r.responded_at
      ) order by r.created_at)
      from public.connection_requests r where r.owner_id = p_user
    ), '[]'),
    'meetings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'request_id', m.request_id,
        'role', case when m.owner_id = p_user then 'host' else 'guest' end,
        'starts_at', m.starts_at,
        'ends_at', m.ends_at,
        'status', m.status,
        'created_at', m.created_at
      ) order by m.starts_at)
      from public.meetings m where p_user in (m.owner_id, m.requester_id)
    ), '[]'),
    'reports_filed', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', rp.id, 'reason', rp.reason, 'details', rp.details, 'status', rp.status,
        'created_at', rp.created_at, 'resolved_at', rp.resolved_at
      ) order by rp.created_at)
      from public.reports rp where rp.reporter_id = p_user
    ), '[]'),
    'blocked_accounts', (select count(*) from public.blocks b where b.blocker_id = p_user),
    'credits', jsonb_build_object(
      'balance', public.credit_balance(p_user),
      'ledger', coalesce((
        select jsonb_agg(jsonb_build_object(
          'delta', c.delta, 'reason', c.reason, 'ref_id', c.ref_id, 'created_at', c.created_at
        ) order by c.id)
        from public.credit_ledger c where c.user_id = p_user
      ), '[]')
    ),
    'verifications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'provider', v.provider, 'status', v.status, 'created_at', v.created_at, 'decided_at', v.decided_at
      ) order by v.created_at)
      from public.verification_sessions v where v.user_id = p_user
    ), '[]'),
    'rules_acceptances', coalesce((
      select jsonb_agg(jsonb_build_object(
        'rules_version', a.rules_version, 'adult_confirmed', a.adult_confirmed, 'accepted_at', a.accepted_at
      ) order by a.rules_version)
      from public.rules_acceptances a where a.user_id = p_user
    ), '[]'),
    'listing_consents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'policy_version', c.policy_version, 'given_at', c.given_at, 'withdrawn_at', c.withdrawn_at
      ) order by c.given_at)
      from public.listing_consents c where c.user_id = p_user
    ), '[]')
  ) into result;

  return result;
end $$;
revoke all on function public.export_user_data(uuid) from public, anon, authenticated;
grant execute on function public.export_user_data(uuid) to service_role;
