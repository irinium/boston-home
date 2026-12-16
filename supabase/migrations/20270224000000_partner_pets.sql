-- Partner's pets (B59): like "Partner's children", a listing says whether a partner's pets are
-- welcome, not wanted, or either way. Before this the only pet fields were her own pets and an
-- allergy, so "doesn't matter" could not be said.
--
-- Search and map rows carry it as the last column of listing_summary; best match treats "no
-- pets" like an allergy (a clash with a listing that has pets), inside the existing pets
-- condition, so scores of listings that do not use it stay the same; the data export lists it.

create type public.partner_pets_pref as enum ('welcome', 'no_pets', 'any');

alter table public.listings add column partner_pets public.partner_pets_pref not null default 'any';
grant insert (partner_pets) on public.listings to authenticated;
grant update (partner_pets) on public.listings to authenticated;

-- ---------------------------------------------------------------------------
-- Result rows: as in 20270214000000_after_meeting, plus partner_pets at the end
-- ---------------------------------------------------------------------------

alter type public.listing_summary add attribute partner_pets public.partner_pets_pref;

create or replace function public.to_listing_summary(
  l public.listings, p_age_band public.age_band, p_languages text[], p_dist double precision,
  p_trusted boolean, p_match integer, p_met_in_video boolean
) returns public.listing_summary
language sql stable set search_path = '' as $$
  select row(l.id, l.title, l.about, l.looking_for, l.country_code, l.city,
    l.target_country_code, l.target_city, p_age_band, p_languages,
    l.has_children, l.children_count, l.children_age_bands, l.partner_children,
    l.pets, l.pet_allergy, l.smoking, l.alcohol, l.diet, l.chronotype, l.work_mode,
    l.living_arrangement, l.relocation, l.move_in, l.separate_rooms, l.expenses,
    cardinality(shown.paths),
    case when p_trusted then shown.paths end,
    case when p_trusted then l.approx_lat end,
    case when p_trusted then l.approx_lng end,
    public.distance_band(p_dist),
    l.published_at,
    p_match,
    p_met_in_video,
    l.partner_pets)::public.listing_summary
  -- As in 20270202010000_listing_read_guard: only approved photos in the owner's own folder.
  from (select array(select p from unnest(l.photo_paths) p
                     where (storage.foldername(p))[1] = l.owner_id::text
                       and public.is_photo_approved('listing-photos', p)) as paths) shown;
$$;

-- ---------------------------------------------------------------------------
-- Best match: as in 20270202020000_best_match, with "no pets" in the pets condition
-- ---------------------------------------------------------------------------

create or replace function public.match_score(mine public.listings, theirs public.listings) returns integer
language sql immutable set search_path = '' as $$
  select case when mine.id is null or count(c.ok) = 0 then null
    else round(100.0 * count(*) filter (where c.ok) / count(c.ok))::integer end
  from (values
    -- children: the owner does not want a partner with children
    (case when mine.has_children is not null
      then not (theirs.partner_children = 'no_children' and mine.has_children)
        and not (mine.partner_children = 'no_children' and coalesce(theirs.has_children, false)) end),
    -- pets, allergies and "no pets", both ways
    -- (B59: "no pets" from the other side clashes like an allergy)
    (not (cardinality(theirs.pets) > 0 and (mine.pet_allergy or mine.partner_pets = 'no_pets'))
      and not (cardinality(mine.pets) > 0 and (theirs.pet_allergy or theirs.partner_pets = 'no_pets'))),
    (case when mine.smoking is not null and theirs.smoking is not null
      then not (array[mine.smoking, theirs.smoking]::text[] @> array['no', 'yes']) end),
    (case when mine.alcohol is not null and theirs.alcohol is not null
      then not (array[mine.alcohol, theirs.alcohol]::text[] @> array['no', 'yes']) end),
    (case when mine.diet is not null and theirs.diet is not null
      then mine.diet = theirs.diet or 'any' in (mine.diet, theirs.diet) end),
    (case when mine.chronotype is not null and theirs.chronotype is not null
      then mine.chronotype = theirs.chronotype or 'flexible' in (mine.chronotype, theirs.chronotype) end),
    -- where to live: one moves in with the other, both look for a new place, or either is flexible
    (case when mine.living_arrangement is not null and theirs.living_arrangement is not null
      then 'flexible' in (mine.living_arrangement, theirs.living_arrangement)
        or (mine.living_arrangement = 'new_place' and theirs.living_arrangement = 'new_place')
        or array[mine.living_arrangement, theirs.living_arrangement]::text[] @> array['my_place', 'partner_place'] end),
    -- move-in timelines at most one step apart
    (case when mine.move_in is not null and theirs.move_in is not null
      then abs(array_position(enum_range(null::public.move_in_timeline), mine.move_in)
        - array_position(enum_range(null::public.move_in_timeline), theirs.move_in)) <= 1 end),
    (case when mine.separate_rooms is not null and theirs.separate_rooms is not null
      then mine.separate_rooms = theirs.separate_rooms end),
    (case when mine.expenses is not null and theirs.expenses is not null
      then mine.expenses = theirs.expenses or 'discuss' in (mine.expenses, theirs.expenses) end)
  ) c(ok);
$$;

-- ---------------------------------------------------------------------------
-- Data export: as in 20270221000000_moderation_notices, plus partner_pets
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
        'partner_pets', l.partner_pets,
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
