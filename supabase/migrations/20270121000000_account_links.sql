-- Duplicate account detection (T30, decision D4).
--
-- One woman can hold several accounts (Apple sign-in is never linked to Google or email), and a
-- suspended member can come back under a new one. Evidence that two accounts belong to the same
-- person links them into the moderation queue:
--   same_photo         a near-identical photo on both accounts (perceptual hash, T24);
--   same_listing_text  the same listing description on both accounts;
--   same_device        the same attested device (App Attest key, T19), recorded by the Edge Function.
-- A link only flags. Nothing here suspends or restricts anyone: a moderator decides, and
-- suspending stays a separate action. Face de-duplication arrives with Didit (T15).

alter type public.moderation_action add value if not exists 'confirm_link';
alter type public.moderation_action add value if not exists 'dismiss_link';

create type public.account_link_kind as enum ('same_photo', 'same_listing_text', 'same_device');
create type public.account_link_status as enum ('open', 'confirmed', 'dismissed');

create table public.account_links (
  id uuid primary key default gen_random_uuid(),
  -- the pair in a fixed order (user_a < user_b), so each pair and kind has one row
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  kind public.account_link_kind not null,
  status public.account_link_status not null default 'open',
  -- what matched at the latest detection: photo paths and distance, or the shared text's length
  evidence jsonb not null default '{}',
  occurrences integer not null default 1 check (occurrences > 0),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  check (user_a < user_b),
  check ((status = 'open') = (decided_at is null)),
  unique (user_a, user_b, kind)
);
create index account_links_queue_idx on public.account_links (created_at, id) where status = 'open';
create index account_links_user_b_idx on public.account_links (user_b);
-- Members must not learn that they are linked: RLS on, no policies, no grants.
alter table public.account_links enable row level security;
revoke all on public.account_links from anon, authenticated;

-- Records evidence that two accounts are one person. A pair a moderator already decided stays
-- decided (a dismissed link is not reopened by the same evidence); only the count and time move.
create function public.record_account_link(p_user uuid, p_other uuid, p_kind public.account_link_kind,
                                           p_evidence jsonb default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_other is null or p_user = p_other then
    return;
  end if;
  -- staff accounts are never members, so they never pair with one
  if public.is_admin(p_user) or public.is_admin(p_other) then
    return;
  end if;
  insert into public.account_links (user_a, user_b, kind, evidence)
  values (least(p_user, p_other), greatest(p_user, p_other), p_kind, coalesce(p_evidence, '{}'))
  on conflict (user_a, user_b, kind) do update
    set occurrences = public.account_links.occurrences + 1,
        last_seen_at = now(),
        evidence = excluded.evidence;
end $$;

-- ---------------------------------------------------------------------------
-- Detection
-- ---------------------------------------------------------------------------

-- A photo hash matched a photo of another account (record_photo_hash sets duplicate_of).
create function public.link_photo_duplicate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  match public.photo_reviews;
begin
  if new.duplicate_of is null or new.duplicate_of is not distinct from old.duplicate_of then
    return null;
  end if;
  select * into match from public.photo_reviews where id = new.duplicate_of;
  if found and match.owner_id <> new.owner_id then
    perform public.record_account_link(new.owner_id, match.owner_id, 'same_photo',
      jsonb_build_object('bucket', new.bucket_id, 'path', new.path,
                         'other_bucket', match.bucket_id, 'other_path', match.path,
                         'other_owner', match.owner_id, 'distance', new.duplicate_distance));
  end if;
  return null;
end $$;

create trigger photo_reviews_link_duplicate after update of duplicate_of on public.photo_reviews
  for each row execute function public.link_photo_duplicate();

-- Listing descriptions short enough to be shared by chance ("Looking for a flatmate") are ignored.
create function public.listing_text_key(p_about text) returns text
language sql immutable set search_path = '' as $$
  select case when char_length(public.normalize_request_text(p_about)) >= 80
              then public.normalize_request_text(p_about) end;
$$;

create index listings_text_key_idx on public.listings (public.listing_text_key(about))
  where public.listing_text_key(about) is not null;

create function public.link_listing_text() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  k text := public.listing_text_key(new.about);
  other record;
begin
  if k is null or (tg_op = 'UPDATE' and k is not distinct from public.listing_text_key(old.about)) then
    return null;
  end if;
  for other in
    select l.owner_id from public.listings l
    where public.listing_text_key(l.about) = k and l.owner_id <> new.owner_id
  loop
    perform public.record_account_link(new.owner_id, other.owner_id, 'same_listing_text',
      jsonb_build_object('length', char_length(k)));
  end loop;
  return null;
end $$;

create trigger listings_link_text after insert or update of about on public.listings
  for each row execute function public.link_listing_text();

-- ---------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------

-- Open links, oldest first, with both accounts. Keyset pagination on (created_at, id).
create function public.admin_link_queue(
  p_after_created_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  id uuid,
  kind public.account_link_kind,
  evidence jsonb,
  occurrences integer,
  created_at timestamptz,
  last_seen_at timestamptz,
  cursor_created_at text,
  a_id uuid,
  a_display_name text,
  a_is_suspended boolean,
  a_created_at timestamptz,
  b_id uuid,
  b_display_name text,
  b_is_suspended boolean,
  b_created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
    select k.id, k.kind, k.evidence, k.occurrences, k.created_at, k.last_seen_at,
      to_char(k.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      a.id, a.display_name, a.is_suspended, a.created_at,
      b.id, b.display_name, b.is_suspended, b.created_at
    from public.account_links k
    join public.profiles a on a.id = k.user_a
    join public.profiles b on b.id = k.user_b
    where k.status = 'open'
      and (p_after_created_at is null
           or (k.created_at, k.id) > (p_after_created_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by k.created_at, k.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- Same person (confirmed) or not (dismissed), with a reason, logged for both accounts.
create function public.admin_decide_link(p_link_id uuid, p_same_person boolean, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text := public.require_reason(p_reason);
  link public.account_links;
begin
  if p_same_person is null then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select * into link from public.account_links where id = p_link_id for update;
  if not found then
    raise exception 'link_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, link.user_a);
  perform public.forbid_self_moderation(admin, link.user_b);
  if link.status <> 'open' then
    raise exception 'link_not_open' using errcode = '55000';
  end if;

  update public.account_links
  set status = case when p_same_person then 'confirmed'::public.account_link_status else 'dismissed' end,
      decided_at = now(), decided_by = admin
  where id = p_link_id;

  perform public.write_moderation_log(admin,
    case when p_same_person then 'confirm_link'::public.moderation_action else 'dismiss_link' end,
    why, p_user := u,
    p_details := jsonb_build_object('link', link.id, 'kind', link.kind,
                                    'other_user', case when u = link.user_a then link.user_b else link.user_a end))
  from unnest(array[link.user_a, link.user_b]) as u;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.record_account_link(uuid, uuid, public.account_link_kind, jsonb) from public, anon, authenticated;
revoke all on function public.link_photo_duplicate() from public, anon, authenticated;
revoke all on function public.link_listing_text() from public, anon, authenticated;
revoke all on function public.admin_link_queue(timestamptz, uuid, integer) from public, anon;
revoke all on function public.admin_decide_link(uuid, boolean, text) from public, anon;

-- device check-in Edge Function (T19): an App Attest key that is already registered to another account
grant execute on function public.record_account_link(uuid, uuid, public.account_link_kind, jsonb) to service_role;
-- The listings index evaluates listing_text_key as the member who saves her listing. Both functions
-- are pure text transformations.
grant execute on function public.normalize_request_text(text) to authenticated;
grant execute on function public.listing_text_key(text) to authenticated;
-- admin panel (each checks require_admin)
grant execute on function public.admin_link_queue(timestamptz, uuid, integer) to authenticated;
grant execute on function public.admin_decide_link(uuid, boolean, text) to authenticated;
