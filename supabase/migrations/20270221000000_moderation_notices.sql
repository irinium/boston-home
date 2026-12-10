-- Statement of reasons (board B44, DSA art. 17): a member whose account is suspended or whose
-- listing is hidden is told what was restricted, on which rule, on which facts, whether it was
-- decided automatically, and how to contest it.
--
-- One row per restriction in `moderation_notices`. The rows are written by triggers on the
-- restriction itself (profiles.is_suspended, listings.status = 'hidden'), so every path that
-- suspends or hides (a moderator, an automatic suspension after serious reports, a device ban,
-- and any later one) leaves a notice; the moderator's RPCs then add the rule and the facts she
-- chose. Lifting the restriction stamps `lifted_at`. The member reads her own notices through
-- `my_moderation_notices()`; the internal `suspended_reason` and the moderation log stay internal.

alter type public.moderation_action add value if not exists 'explain_suspension';
alter type public.moderation_action add value if not exists 'explain_hidden_listing';

create table public.moderation_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  listing_id uuid references public.listings (id) on delete set null,
  restriction text not null check (restriction in ('account_suspended', 'listing_hidden')),
  -- The community rule or term the decision rests on; the app shows its text.
  ground text not null default 'other' check (ground in (
    'not_a_woman', 'threats', 'harassment', 'stalking', 'fake_profile', 'inappropriate_content',
    'underage', 'scam', 'commerce', 'child_photos', 'banned_device', 'other'
  )),
  -- The facts, written for her by the moderator. Never names the reporter.
  statement text check (statement is null or char_length(statement) between 1 and 1000),
  automated boolean not null default false,
  created_at timestamptz not null default now(),
  lifted_at timestamptz,
  -- When a moderator wrote the rule and the facts for a restriction already in force (an automatic
  -- one, a device ban, or one older than this table).
  reviewed_at timestamptz
);
create index moderation_notices_user on public.moderation_notices (user_id, created_at desc);
-- At most one open notice per restriction.
create unique index moderation_notices_open_account on public.moderation_notices (user_id)
  where restriction = 'account_suspended' and lifted_at is null;
create unique index moderation_notices_open_listing on public.moderation_notices (listing_id)
  where restriction = 'listing_hidden' and lifted_at is null;
alter table public.moderation_notices enable row level security;
revoke all on public.moderation_notices from anon, authenticated;

-- The rule behind a report reason (automatic suspensions follow the report that triggered them).
create function public.notice_ground_of_report(p_reason public.report_reason) returns text
language sql immutable set search_path = '' as $$
  select case p_reason
    when 'is_man' then 'not_a_woman'
    when 'threat' then 'threats'
    when 'harassment' then 'harassment'
    when 'stalking' then 'stalking'
    when 'fake' then 'fake_profile'
    when 'inappropriate' then 'inappropriate_content'
    when 'underage' then 'underage'
    when 'scam' then 'scam'
    else 'other'
  end;
$$;
revoke all on function public.notice_ground_of_report(public.report_reason) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Writing and lifting notices (triggers)
-- ---------------------------------------------------------------------------

create function public.notice_on_suspension() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  report_reason public.report_reason;
begin
  if new.is_suspended and not old.is_suspended then
    if new.suspended_reason like 'auto: report %' then
      select r.reason into report_reason from public.reports r
      where r.id::text = substr(new.suspended_reason, char_length('auto: report ') + 1);
      insert into public.moderation_notices (user_id, restriction, ground, automated)
      values (new.id, 'account_suspended', public.notice_ground_of_report(report_reason), true);
    elsif new.suspended_reason = 'device ban' then
      insert into public.moderation_notices (user_id, restriction, ground, automated)
      values (new.id, 'account_suspended', 'banned_device', true);
    else
      -- A moderator: admin_suspend_account fills in the rule and the facts right after.
      insert into public.moderation_notices (user_id, restriction)
      values (new.id, 'account_suspended');
    end if;
  elsif old.is_suspended and not new.is_suspended then
    update public.moderation_notices set lifted_at = now()
    where user_id = new.id and restriction = 'account_suspended' and lifted_at is null;
  end if;
  return null;
end $$;
create trigger profiles_moderation_notice after update of is_suspended on public.profiles
  for each row execute function public.notice_on_suspension();

create function public.notice_on_listing_hidden() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'hidden' and old.status <> 'hidden' then
    insert into public.moderation_notices (user_id, listing_id, restriction)
    values (new.owner_id, new.id, 'listing_hidden');
  elsif old.status = 'hidden' and new.status <> 'hidden' then
    update public.moderation_notices set lifted_at = now()
    where listing_id = new.id and restriction = 'listing_hidden' and lifted_at is null;
  end if;
  return null;
end $$;
create trigger listings_moderation_notice after update of status on public.listings
  for each row execute function public.notice_on_listing_hidden();

-- Restrictions already in force get a notice too, so nobody stays without one.
insert into public.moderation_notices (user_id, restriction, ground, automated)
select p.id, 'account_suspended',
  case
    when p.suspended_reason like 'auto: report %' then coalesce((
      select public.notice_ground_of_report(r.reason) from public.reports r
      where r.id::text = substr(p.suspended_reason, char_length('auto: report ') + 1)), 'other')
    when p.suspended_reason = 'device ban' then 'banned_device'
    else 'other'
  end,
  coalesce(p.suspended_reason like 'auto: report %' or p.suspended_reason = 'device ban', false)
from public.profiles p where p.is_suspended;
insert into public.moderation_notices (user_id, listing_id, restriction)
select l.owner_id, l.id, 'listing_hidden' from public.listings l where l.status = 'hidden';

-- ---------------------------------------------------------------------------
-- The moderator states the rule and the facts
-- ---------------------------------------------------------------------------

-- Checks what the moderator writes for the member: a known rule, and facts of 1-1000 characters
-- (empty means none; the app then shows the rule alone).
create function public.require_notice(p_ground text, p_statement text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  trimmed text := nullif(btrim(coalesce(p_statement, '')), '');
begin
  if p_ground is null or p_ground not in (
    'not_a_woman', 'threats', 'harassment', 'stalking', 'fake_profile', 'inappropriate_content',
    'underage', 'scam', 'commerce', 'child_photos', 'banned_device', 'other'
  ) then
    raise exception 'invalid_ground' using errcode = '22023';
  end if;
  if char_length(trimmed) > 1000 then
    raise exception 'statement_too_long' using errcode = '22023';
  end if;
  return trimmed;
end $$;
revoke all on function public.require_notice(text, text) from public, anon, authenticated;

-- Same as in 20261204000000_moderation.sql, plus the rule and the facts for the member. The
-- two-argument versions are replaced; called with two arguments these still work (rule 'other').
drop function public.admin_suspend_account(uuid, text);
create function public.admin_suspend_account(
  p_user_id uuid, p_reason text, p_ground text default 'other', p_statement text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  facts text := public.require_notice(p_ground, p_statement);
  target public.profiles;
begin
  perform public.forbid_self_moderation(admin, p_user_id);
  select * into target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if target.is_suspended then
    raise exception 'already_suspended' using errcode = '55000';
  end if;
  update public.profiles set is_suspended = true, suspended_reason = why where id = p_user_id;
  update public.moderation_notices set ground = p_ground, statement = facts
  where user_id = p_user_id and restriction = 'account_suspended' and lifted_at is null;
  perform public.write_moderation_log(admin, 'suspend_account', why, p_user := p_user_id,
    p_details := jsonb_build_object('ground', p_ground));
end $$;

drop function public.admin_hide_listing(uuid, text);
create function public.admin_hide_listing(
  p_listing_id uuid, p_reason text, p_ground text default 'other', p_statement text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  facts text := public.require_notice(p_ground, p_statement);
  target public.listings;
begin
  select * into target from public.listings where id = p_listing_id for update;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, target.owner_id);
  if target.status = 'hidden' then
    raise exception 'already_hidden' using errcode = '55000';
  end if;
  update public.listings set status = 'hidden' where id = p_listing_id;
  update public.moderation_notices set ground = p_ground, statement = facts
  where listing_id = p_listing_id and restriction = 'listing_hidden' and lifted_at is null;
  perform public.write_moderation_log(admin, 'hide_listing', why, p_user := target.owner_id,
    p_listing := p_listing_id, p_details := jsonb_build_object('previous_status', target.status, 'ground', p_ground));
end $$;

revoke all on function public.admin_suspend_account(uuid, text, text, text) from public, anon;
revoke all on function public.admin_hide_listing(uuid, text, text, text) from public, anon;
grant execute on function public.admin_suspend_account(uuid, text, text, text) to authenticated;
grant execute on function public.admin_hide_listing(uuid, text, text, text) to authenticated;

-- A restriction already in force (automatic, a device ban, or older than this table) gets its rule
-- and facts afterwards. The restriction itself does not change and no email goes out.
create function public.admin_explain_suspension(
  p_user_id uuid, p_reason text, p_ground text, p_statement text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  facts text := public.require_notice(p_ground, p_statement);
begin
  perform public.forbid_self_moderation(admin, p_user_id);
  update public.moderation_notices set ground = p_ground, statement = facts, reviewed_at = now()
  where user_id = p_user_id and restriction = 'account_suspended' and lifted_at is null;
  if not found then
    raise exception 'not_suspended' using errcode = '55000';
  end if;
  perform public.write_moderation_log(admin, 'explain_suspension', why, p_user := p_user_id,
    p_details := jsonb_build_object('ground', p_ground));
end $$;

create function public.admin_explain_hidden_listing(
  p_listing_id uuid, p_reason text, p_ground text, p_statement text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  facts text := public.require_notice(p_ground, p_statement);
  owner uuid;
begin
  select owner_id into owner from public.listings where id = p_listing_id;
  if not found then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, owner);
  update public.moderation_notices set ground = p_ground, statement = facts, reviewed_at = now()
  where listing_id = p_listing_id and restriction = 'listing_hidden' and lifted_at is null;
  if not found then
    raise exception 'not_hidden' using errcode = '55000';
  end if;
  perform public.write_moderation_log(admin, 'explain_hidden_listing', why, p_user := owner,
    p_listing := p_listing_id, p_details := jsonb_build_object('ground', p_ground));
end $$;

revoke all on function public.admin_explain_suspension(uuid, text, text, text) from public, anon;
revoke all on function public.admin_explain_hidden_listing(uuid, text, text, text) from public, anon;
grant execute on function public.admin_explain_suspension(uuid, text, text, text) to authenticated;
grant execute on function public.admin_explain_hidden_listing(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- What she sees
-- ---------------------------------------------------------------------------

-- Her notices: those in force, and lifted ones for 30 days, newest first.
create function public.my_moderation_notices()
returns table (
  id uuid, restriction text, ground text, statement text, automated boolean,
  created_at timestamptz, lifted_at timestamptz, reviewed_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.restriction, n.ground, n.statement, n.automated, n.created_at, n.lifted_at, n.reviewed_at
  from public.moderation_notices n
  where n.user_id = auth.uid()
    and (n.lifted_at is null or n.lifted_at > now() - interval '30 days')
  order by n.created_at desc
  limit 20;
$$;
revoke all on function public.my_moderation_notices() from public, anon;
grant execute on function public.my_moderation_notices() to authenticated;

-- The hide email says where to find the reason (a pause by a suspension or the system does not).
create or replace function public.email_on_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'active' and new.status in ('paused', 'hidden')
     and auth.uid() is distinct from new.owner_id then
    perform public.enqueue_email(new.owner_id, 'listing_paused', gen_random_uuid(),
      jsonb_build_object('hidden', new.status = 'hidden'));
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Data export: same function as in 20270150000000_community_rules.sql, plus the notices
-- ---------------------------------------------------------------------------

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
    ), '[]'),
    'moderation_notices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'restriction', n.restriction, 'ground', n.ground, 'statement', n.statement,
        'automated', n.automated, 'created_at', n.created_at, 'lifted_at', n.lifted_at, 'reviewed_at', n.reviewed_at
      ) order by n.created_at)
      from public.moderation_notices n where n.user_id = p_user
    ), '[]')
  ) into result;

  return result;
end $$;
revoke all on function public.export_user_data(uuid) from public, anon, authenticated;
grant execute on function public.export_user_data(uuid) to service_role;
