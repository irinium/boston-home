-- T70a (decision 2026-12-11): photos are optional and need no moderator.
-- * A member is trusted (sees listing photos and the map, publishes, sends requests) when she is
--   not suspended and, if the selfie check is switched on, has passed it. A profile photo is no
--   longer required.
-- * A new or replaced photo is approved at upload (decided_by null = automatic), so it shows at
--   once; reports and the moderator tools still act on it afterwards.
-- * A request needs a name, not a photo.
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
