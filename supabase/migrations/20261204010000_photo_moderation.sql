-- Photo moderation: every new profile or listing photo waits in a review queue before anyone but
-- its owner (and moderators) can load it, and near-duplicates across accounts are flagged.
--
-- Flow:
--   1. The app uploads to Storage as before. A trigger on storage.objects adds a `pending` row to
--      `photo_reviews` (re-uploading the same path sends it back to `pending`).
--   2. The `photo-hash` Edge Function (pg_cron, every minute while work is waiting) downloads each
--      pending photo, computes a 64-bit difference hash and calls `record_photo_hash`, which links the
--      closest photo of another account within `photo_duplicate_max_distance()` bits.
--   3. A moderator approves or rejects it in the admin panel. A rejected photo is detached from the
--      profile and listing. Both decisions go to moderation_log.
-- Storage read policies for other members now also require an approved review. Only the hash is
-- stored; no image data or embeddings leave Storage.

alter type public.moderation_action add value if not exists 'approve_photo';
alter type public.moderation_action add value if not exists 'reject_photo';

create type public.photo_review_status as enum ('pending', 'approved', 'rejected');

create table public.photo_reviews (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null check (bucket_id in ('profile-photos', 'listing-photos')),
  path text not null check (char_length(path) <= 200),
  owner_id uuid not null references auth.users (id) on delete cascade,
  status public.photo_review_status not null default 'pending',
  -- 64-bit difference hash (dHash) as a signed bigint; null until photo-hash has run.
  phash bigint,
  hash_attempts smallint not null default 0,
  duplicate_of uuid references public.photo_reviews (id) on delete set null,
  duplicate_distance smallint check (duplicate_distance between 0 and 64),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  unique (bucket_id, path)
);
create index photo_reviews_queue_idx on public.photo_reviews (status, created_at, id);
create index photo_reviews_unhashed_idx on public.photo_reviews (created_at) where phash is null and status = 'pending';
create index photo_reviews_hashed_idx on public.photo_reviews (owner_id) where phash is not null;

alter table public.photo_reviews enable row level security;
-- Owners may see the state of their own photos (to show "under review"); nothing else for clients.
revoke all on public.photo_reviews from public, anon, authenticated;
grant select (id, bucket_id, path, status, created_at, decided_at) on public.photo_reviews to authenticated;
create policy photo_reviews_own on public.photo_reviews for select to authenticated using (owner_id = auth.uid());

-- Every photo already in Storage was visible before this migration: keep it visible.
insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
select o.bucket_id, o.name, (storage.foldername(o.name))[1]::uuid, 'approved', now()
from storage.objects o
join auth.users u on u.id::text = (storage.foldername(o.name))[1]
where o.bucket_id in ('profile-photos', 'listing-photos')
on conflict (bucket_id, path) do nothing;

-- ---------------------------------------------------------------------------
-- Queueing uploads
-- ---------------------------------------------------------------------------

-- Paths are `<user id>/<file>` (enforced by the "own uploads" policy), so the folder names the owner.
create function public.queue_photo_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
begin
  if new.bucket_id not in ('profile-photos', 'listing-photos') then
    return new;
  end if;
  -- An overwrite (Storage upsert) changes the object's version; other updates (metadata, access
  -- times) keep the decision.
  if tg_op = 'UPDATE' and new.name = old.name and new.bucket_id = old.bucket_id
     and (to_jsonb(new) ->> 'version') is not distinct from (to_jsonb(old) ->> 'version') then
    return new;
  end if;
  begin
    owner := ((storage.foldername(new.name))[1])::uuid;
  exception when invalid_text_representation then
    return new;
  end;
  if owner is null or not exists (select 1 from auth.users u where u.id = owner) then
    return new;
  end if;
  insert into public.photo_reviews (bucket_id, path, owner_id)
  values (new.bucket_id, new.name, owner)
  on conflict (bucket_id, path) do update
    set status = 'pending', phash = null, hash_attempts = 0, duplicate_of = null, duplicate_distance = null,
        created_at = now(), decided_at = null, decided_by = null;
  return new;
end $$;

create trigger objects_queue_photo_review after insert or update on storage.objects
  for each row execute function public.queue_photo_review();

create function public.forget_photo_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.photo_reviews where bucket_id = old.bucket_id and path = old.name;
  return old;
end $$;

create trigger objects_forget_photo_review after delete on storage.objects
  for each row execute function public.forget_photo_review();

-- ---------------------------------------------------------------------------
-- Visibility
-- ---------------------------------------------------------------------------

create function public.is_photo_approved(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.photo_reviews r
    where r.bucket_id = p_bucket and r.path = p_path and r.status = 'approved'
  );
$$;

-- A moderator's session in good standing (same rule as require_admin, without raising).
create function public.is_moderator_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((public.admin_access(auth.uid()) ->> 'is_admin')::boolean, false)
     and coalesce((public.admin_access(auth.uid()) ->> 'mfa_verified')::boolean, false);
$$;

-- Photos are never overwritten in place: the app uploads every photo to a new path, and without
-- this policy a client cannot upsert or move an object. So the file a moderator looked at is the
-- file she approves, and a signed link never starts serving a different picture. (A service-role
-- overwrite still sends the photo back to review, see queue_photo_review.)
drop policy "own updates" on storage.objects;

-- Her own approved photo: reviewed, approved, and in her own folder. A profile or listing that
-- points at someone else's photo, or at a pending or rejected one, does not count.
create function public.is_own_approved_photo(p_bucket text, p_path text, p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_path is not null and p_owner is not null and exists (
    select 1 from public.photo_reviews r
    where r.bucket_id = p_bucket and r.path = p_path and r.owner_id = p_owner and r.status = 'approved'
  );
$$;

-- With the selfie check off, an approved profile photo of her own is what makes her trusted:
-- a pending or rejected photo, or another woman's, does not. (Selfie-verified members unchanged.)
create or replace function public.is_trusted(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p, public.app_settings s
    where p.id = p_user and not p.is_suspended
      and (
        p.verification_status = 'verified'
        or (not s.selfie_verification_required
            and public.is_own_approved_photo('profile-photos', p.photo_path, p.id))
      )
  );
$$;

-- Same rules as in the initial migration, plus: other members only see approved photos, and only
-- on the profile or listing of the woman who uploaded them.
drop policy "listing photos read" on storage.objects;
create policy "listing photos read" on storage.objects for select to authenticated using (
  bucket_id = 'listing-photos'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (
      public.is_photo_approved(bucket_id, name)
      and exists (
        select 1 from public.listings l
        where name = any (l.photo_paths)
          and l.owner_id::text = (storage.foldername(name))[1]
          and l.status = 'active'
          and public.is_trusted(auth.uid())
          and public.is_trusted(l.owner_id)
          and not public.is_blocked_between(auth.uid(), l.owner_id)
      )
    )
  )
);

drop policy "profile photos read" on storage.objects;
create policy "profile photos read" on storage.objects for select to authenticated using (
  bucket_id = 'profile-photos'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (
      public.is_photo_approved(bucket_id, name)
      and exists (
        select 1 from public.connection_requests r
        join public.profiles p on p.id = r.requester_id
        where p.photo_path = name
          and p.id::text = (storage.foldername(name))[1]
          and r.owner_id = auth.uid()
          and not public.is_blocked_between(r.owner_id, r.requester_id)
      )
    )
  )
);

-- Moderators (aal2, not suspended) can load any profile or listing photo to review it.
create policy "moderators read photos" on storage.objects for select to authenticated using (
  bucket_id in ('profile-photos', 'listing-photos') and public.is_moderator_session()
);

-- ---------------------------------------------------------------------------
-- Hashing (service role only: called by the photo-hash Edge Function)
-- ---------------------------------------------------------------------------

-- Two dHashes this close (out of 64 bits) are treated as the same picture: re-encoded, resized
-- or lightly cropped copies typically differ by under 6 bits; unrelated photos by about 32.
create function public.photo_duplicate_max_distance() returns integer
language sql immutable set search_path = '' as $$ select 6 $$;

create function public.photo_hash_distance(a bigint, b bigint) returns integer
language sql immutable set search_path = '' as $$ select bit_count((a # b)::bit(64))::integer $$;

-- Stores the hash and links the closest photo of another account, if it is close enough. A linear
-- scan is fine for the expected volume (well under a second at 100k photos); a BK-tree or
-- multi-index hashing would replace it later.
create function public.record_photo_hash(p_review_id uuid, p_hash bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  review public.photo_reviews;
  match record;
begin
  select * into review from public.photo_reviews where id = p_review_id for update;
  if not found then
    raise exception 'photo_not_found' using errcode = 'P0002';
  end if;

  select r.id, public.photo_hash_distance(r.phash, p_hash) as distance into match
  from public.photo_reviews r
  where r.phash is not null and r.owner_id <> review.owner_id and r.id <> review.id
    and r.status <> 'rejected'
    and public.photo_hash_distance(r.phash, p_hash) <= public.photo_duplicate_max_distance()
  order by public.photo_hash_distance(r.phash, p_hash), r.created_at
  limit 1;

  update public.photo_reviews
  set phash = p_hash, duplicate_of = match.id, duplicate_distance = match.distance
  where id = p_review_id;
  return jsonb_build_object('duplicate_of', match.id, 'distance', match.distance);
end $$;

-- After three failed downloads or decodes the photo stays in the queue unhashed, for a person.
create function public.record_photo_hash_failure(p_review_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.photo_reviews set hash_attempts = hash_attempts + 1 where id = p_review_id;
$$;

-- ---------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------

-- Pending photos: flagged duplicates first, then oldest. Keyset pagination on (priority, created_at, id).
create function public.admin_photo_queue(
  p_after_priority integer default null,
  p_after_created_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  id uuid,
  bucket_id text,
  path text,
  owner_id uuid,
  owner_display_name text,
  owner_is_suspended boolean,
  priority integer,
  created_at timestamptz,
  cursor_created_at text,
  hashed boolean,
  hash_failed boolean,
  duplicate_id uuid,
  duplicate_bucket_id text,
  duplicate_path text,
  duplicate_owner_id uuid,
  duplicate_owner_display_name text,
  duplicate_status public.photo_review_status,
  duplicate_distance integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
    select q.id, q.bucket_id, q.path, q.owner_id, p.display_name, coalesce(p.is_suspended, false), q.priority,
      q.created_at, to_char(q.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      q.phash is not null, q.phash is null and q.hash_attempts >= 3,
      d.id, d.bucket_id, d.path, d.owner_id, dp.display_name, d.status, q.duplicate_distance::integer
    from (
      select r.*, case when r.duplicate_of is not null then 0 else 1 end as priority
      from public.photo_reviews r
      where r.status = 'pending'
    ) q
    left join public.profiles p on p.id = q.owner_id
    left join public.photo_reviews d on d.id = q.duplicate_of
    left join public.profiles dp on dp.id = d.owner_id
    where p_after_created_at is null
       or (q.priority, q.created_at, q.id) > (coalesce(p_after_priority, 0), p_after_created_at,
                                              coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid))
    order by q.priority, q.created_at, q.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- Approve, or reject with a reason. A rejected photo is removed from her profile and listing.
create function public.admin_decide_photo(p_review_id uuid, p_approve boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  admin uuid := public.require_admin();
  why text;
  review public.photo_reviews;
begin
  if p_approve is null then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  why := case when p_approve then btrim(coalesce(p_reason, '')) else public.require_reason(p_reason) end;
  if char_length(why) > 500 then
    raise exception 'reason_too_long' using errcode = '22023';
  end if;
  select * into review from public.photo_reviews where id = p_review_id for update;
  if not found then
    raise exception 'photo_not_found' using errcode = 'P0002';
  end if;
  perform public.forbid_self_moderation(admin, review.owner_id);
  if review.status <> 'pending' then
    raise exception 'photo_not_pending' using errcode = '55000';
  end if;

  update public.photo_reviews
  set status = case when p_approve then 'approved'::public.photo_review_status else 'rejected' end,
      decided_at = now(), decided_by = admin
  where id = p_review_id;

  if not p_approve then
    update public.profiles set photo_path = null where id = review.owner_id and photo_path = review.path;
    update public.listings set photo_paths = array_remove(photo_paths, review.path)
    where owner_id = review.owner_id and review.path = any (photo_paths);
  end if;

  perform public.write_moderation_log(admin,
    case when p_approve then 'approve_photo'::public.moderation_action else 'reject_photo' end,
    why, p_user := review.owner_id,
    p_details := jsonb_build_object('bucket', review.bucket_id, 'path', review.path,
                                    'duplicate_of', review.duplicate_of, 'distance', review.duplicate_distance));
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.queue_photo_review() from public, anon, authenticated;
revoke all on function public.forget_photo_review() from public, anon, authenticated;
revoke all on function public.is_photo_approved(text, text) from public, anon;
revoke all on function public.is_moderator_session() from public, anon;
revoke all on function public.is_own_approved_photo(text, text, uuid) from public, anon, authenticated;
revoke all on function public.photo_duplicate_max_distance() from public, anon, authenticated;
revoke all on function public.photo_hash_distance(bigint, bigint) from public, anon, authenticated;
revoke all on function public.record_photo_hash(uuid, bigint) from public, anon, authenticated;
revoke all on function public.record_photo_hash_failure(uuid) from public, anon, authenticated;
revoke all on function public.admin_photo_queue(integer, timestamptz, uuid, integer) from public, anon;
revoke all on function public.admin_decide_photo(uuid, boolean, text) from public, anon;

-- used inside storage policies
grant execute on function public.is_photo_approved(text, text) to authenticated;
grant execute on function public.is_moderator_session() to authenticated;
-- photo-hash Edge Function
grant execute on function public.record_photo_hash(uuid, bigint) to service_role;
grant execute on function public.record_photo_hash_failure(uuid) to service_role;
grant select on public.photo_reviews to service_role;
-- admin panel (each checks require_admin)
grant execute on function public.admin_photo_queue(integer, timestamptz, uuid, integer) to authenticated;
grant execute on function public.admin_decide_photo(uuid, boolean, text) to authenticated;

-- Run photo-hash every minute where pg_cron, pg_net and Vault exist (Supabase), only while pending
-- photos wait for a hash. Reads the Vault secrets `project_url` and `photo_hash_secret`; a missing
-- secret raises so the failure shows in cron.job_run_details.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_namespace where nspname = 'vault') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('photo-hash', '* * * * *', $job$
      do $run$
      declare
        base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
        secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'photo_hash_secret');
      begin
        if base is null or secret is null then
          raise exception 'photo-hash: Vault secret project_url or photo_hash_secret is missing';
        end if;
        if exists (select 1 from public.photo_reviews where phash is null and status = 'pending' and hash_attempts < 3) then
          perform net.http_post(
            url := base || '/functions/v1/photo-hash',
            headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret)
          );
        end if;
      end $run$
    $job$);
  end if;
end $$;
