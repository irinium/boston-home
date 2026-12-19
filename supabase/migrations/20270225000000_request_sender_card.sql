-- B51: an owner decides on an incoming request with only its status and date in front of her, and
-- the message may be empty. Two changes:
--
-- * incoming_request_senders(): for each request to her listing, the sender's card: name, age band,
--   languages, approved profile photo path and the city of the sender's own listing. The city is
--   given only while the request is open (pending or accepted), only for an active or paused
--   listing, and never when the sender hid her listing from the owner's country (T21, the same
--   rule listing_open_to_me applies to members who already sent a request). The profile fields are those profiles_select already lets her read; the
--   photo is readable through the "profile photos read" storage policy; the city is new to her and
--   is the only reason this is a function. Blocked pairs get no card.
-- * send_connection_request requires a message of at least request_message_min_length() characters
--   (after trimming), raised as message_required. Requests already sent are left as they are.

create function public.request_message_min_length() returns integer
language sql immutable set search_path = '' as $$ select 10 $$;
-- The app mirrors it as MIN_MESSAGE_LENGTH in src/features/request-sender/domain.ts, for the hint only.
revoke all on function public.request_message_min_length() from public, anon, authenticated;

create function public.incoming_request_senders()
returns table (
  request_id uuid,
  requester_id uuid,
  display_name text,
  age_band public.age_band,
  languages text[],
  photo_path text,
  country_code text,
  city text
)
language sql stable security definer set search_path = '' as $$
  select r.id, p.id, p.display_name, p.age_band, p.languages,
    case when public.is_photo_approved('profile-photos', p.photo_path)
              and (storage.foldername(p.photo_path))[1] = p.id::text
         then p.photo_path end,
    l.country_code, l.city
  from public.connection_requests r
  join public.profiles p on p.id = r.requester_id
  left join public.listings l on l.owner_id = p.id and l.status in ('active', 'paused')
    and r.status in ('pending', 'accepted')
    and not public.hidden_by_country(r.owner_id, l)
  where r.owner_id = auth.uid()
    and not public.is_blocked_between(r.owner_id, r.requester_id)
  order by r.created_at desc
  limit 100;
$$;
revoke all on function public.incoming_request_senders() from public, anon;
grant execute on function public.incoming_request_senders() to authenticated;

-- send_connection_request: as in 20270223000000_photos_optional, plus the minimum message length.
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
  -- The owner decides on the message and the sender's card alone, so an empty "hi" is not enough.
  if char_length(p_message) < public.request_message_min_length() then
    raise exception 'message_required' using errcode = '22023';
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
