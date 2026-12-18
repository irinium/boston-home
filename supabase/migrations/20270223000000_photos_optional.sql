-- T70a (decision 2026-12-11): photos are optional and need no moderator.
-- * A member is trusted (sees listing photos and the map, publishes, sends requests) when she is
--   not suspended and, if the selfie check is switched on, has passed it. A profile photo is no
--   longer required.
-- * A new or replaced photo is approved at upload (decided_by null = automatic), so it shows at
--   once; reports and the moderator tools still act on it afterwards.
-- * A request needs a name, not a photo.
-- * The hasher now hashes every photo that is not rejected (it used to wait for 'pending'), so
--   copies of another account's photo are still flagged. Photos approved at upload show in the
--   moderator queue when flagged as a copy or when their owner has an open report, and a moderator
--   can take down an approved photo.
-- Photos waiting in the old queue are approved.

create or replace function public.is_trusted(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p, public.app_settings s
    where p.id = p_user and not p.is_suspended
      and (p.verification_status = 'verified' or not s.selfie_verification_required)
  );
$$;

create or replace function public.queue_photo_review() returns trigger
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
  insert into public.photo_reviews (bucket_id, path, owner_id, status, decided_at)
  values (new.bucket_id, new.name, owner, 'approved', now())
  on conflict (bucket_id, path) do update
    set status = 'approved', phash = null, hash_attempts = 0, duplicate_of = null, duplicate_distance = null,
        created_at = now(), decided_at = now(), decided_by = null;
  return new;
end $$;

create or replace function public.send_connection_request(p_listing_id uuid, p_message text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  me public.profiles;
  target public.listings;
  settings public.app_settings;
  sent_today integer;
  daily_limit integer;
  new_id uuid;
begin
  if viewer is null then
    raise exception 'auth_required' using errcode = '42501';
  end if;
  select * into me from public.profiles where id = viewer;
  if not public.is_trusted(viewer) then
    raise exception 'verification_required' using errcode = '42501';
  end if;
  if me.display_name is null then
    raise exception 'profile_incomplete' using errcode = '22023';
  end if;

  select * into target from public.listings where id = p_listing_id;
  -- The owner's rules are checked here, with the other "unavailable" reasons and before the
  -- message checks, so a member who does not qualify cannot tell the listing still exists.
  if not found or target.status <> 'active' or not public.is_trusted(target.owner_id)
     or (target.owner_id <> viewer
         and (not public.can_interact(viewer, target.owner_id, 'request')
              or not public.listing_visible_to(viewer, target))) then
    raise exception 'listing_unavailable' using errcode = 'P0002';
  end if;
  if target.owner_id = viewer then
    raise exception 'own_listing' using errcode = '22023';
  end if;

  p_message := btrim(coalesce(p_message, ''));
  if char_length(p_message) > 300 then
    raise exception 'message_too_long' using errcode = '22001';
  end if;
  if public.contains_contact_info(p_message) then
    raise exception 'contact_info_not_allowed' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.connection_requests
    where listing_id = p_listing_id and requester_id = viewer and status in ('pending', 'accepted')
  ) then
    raise exception 'request_exists' using errcode = '23505';
  end if;

  select * into settings from public.app_settings;
  daily_limit := case
    when me.created_at > now() - make_interval(days => settings.new_account_days)
      then settings.new_account_daily_requests
    else settings.daily_requests
  end;
  select count(*) into sent_today from public.connection_requests
  where requester_id = viewer and created_at > now() - interval '24 hours';
  if sent_today >= daily_limit then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  new_id := gen_random_uuid();
  if settings.paid_requests_enabled then
    perform public.spend_credit(viewer, 'request_sent', new_id);
  end if;

  insert into public.connection_requests (id, listing_id, owner_id, requester_id, message)
  values (new_id, p_listing_id, target.owner_id, viewer, p_message);
  return new_id;
end $$;

update public.photo_reviews set status = 'approved', decided_at = now() where status = 'pending';

drop index public.photo_reviews_unhashed_idx;
create index photo_reviews_unhashed_idx on public.photo_reviews (created_at) where phash is null and status <> 'rejected';

create or replace function public.admin_photo_queue(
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
      -- Photos put back in the queue, and photos approved at upload that the hasher flagged as a
      -- near copy of another account's photo (T70a), so a moderator still sees stolen photos.
      -- Also photos approved at upload by a member with an open report, so a moderator can take
      -- down a reported photo that is not a copy (nudity, someone else's face).
      where r.status = 'pending'
         or (r.status = 'approved' and r.decided_by is null and r.duplicate_of is not null)
         or (r.status = 'approved' and r.decided_by is null and exists (
               select 1 from public.reports rep
               where rep.reported_id = r.owner_id and rep.status in ('open', 'reviewing')))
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

create or replace function public.admin_decide_photo(p_review_id uuid, p_approve boolean, p_reason text default '')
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
  -- Since T70a photos are approved at upload, so a moderator may also take down an approved photo
  -- (after a report, or a flagged copy). A photo a moderator already decided cannot be approved again,
  -- and a rejected one stays rejected.
  if review.status = 'rejected'
     or (p_approve and review.status = 'approved' and review.decided_by is not null) then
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

create or replace function public.health_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  failures jsonb := '[]';
begin
  -- pg_cron exists only on Supabase; elsewhere (tests, local Postgres) there is nothing to read.
  if to_regclass('cron.job_run_details') is not null and to_regclass('cron.job') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('job', j.jobname, 'failures', f.n, 'last_error', left(f.msg, 300))
                                order by j.jobname), '[]')
      from (
        select d.jobid, count(*) as n, (array_agg(d.return_message order by d.end_time desc))[1] as msg
        from cron.job_run_details d
        where d.status = 'failed' and d.end_time > now() - interval '15 minutes'
        group by d.jobid
      ) f
      join cron.job j on j.jobid = f.jobid
    $q$ into failures;
  end if;

  return jsonb_build_object(
    'cron_failures', failures,
    -- Video rooms that should have been closed more than 5 minutes ago.
    'stale_room_closures', public.stale_room_closures(),
    -- Pushes due for more than 10 minutes and still not sent or dropped.
    'push_backlog', (
      select count(*) from public.notification_outbox
      where sent_at is null and send_after < now() - interval '10 minutes'
    ),
    -- Emails due for more than 10 minutes that still have attempts left.
    'email_backlog', (
      select count(*) from public.email_outbox
      where sent_at is null and send_after < now() - interval '10 minutes'
        and attempts < public.email_max_attempts()
    ),
    -- Emails that used up their attempts in the last day.
    'email_failed', (
      select count(*) from public.email_outbox
      where sent_at is null and attempts >= public.email_max_attempts()
        and created_at > now() - interval '1 day'
    ),
    -- New photos the hasher has not touched after 10 minutes (photo moderation).
    'photo_hash_backlog', (
      select count(*) from public.photo_reviews
      where status <> 'rejected' and phash is null and hash_attempts = 0
        and created_at < now() - interval '10 minutes'
    ),
    -- Serious-report alerts still unsent 15 minutes after they were queued (moderator alerts).
    'moderator_alert_backlog', (
      select count(*) from public.moderator_alerts m
      join public.reports r on r.id = m.report_id
      where m.sent_at is null and m.created_at < now() - interval '15 minutes'
        and r.status in ('open', 'reviewing')
    )
  );
end $$;

-- The hash job asks the Edge Function only when there is work; recreate it with the new rule.
do $$
begin
  if to_regclass('cron.job') is null then
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'photo-hash') then
    perform cron.schedule('photo-hash', '* * * * *', $job$
      do $run$
      declare
        base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
        secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'photo_hash_secret');
      begin
        if base is null or secret is null then
          raise exception 'photo-hash: Vault secret project_url or photo_hash_secret is missing';
        end if;
        if exists (select 1 from public.photo_reviews where phash is null and status <> 'rejected' and hash_attempts < 3) then
          perform net.http_post(
            url := base || '/functions/v1/photo-hash',
            headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret)
          );
        end if;
      end $run$
    $job$);
  end if;
end $$;
