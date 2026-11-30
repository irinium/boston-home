-- Best match and saved filters (T20).
--
-- Best match: how well the searcher's own listing fits a listing's conditions, from 0 to 100.
-- It is computed on the server from fields both listings already have, so the client cannot
-- fake it and no new data is collected. Each condition both sides have filled in counts once;
-- the score is the share that is compatible. Guests and members without a listing get no score.
--
-- Saved filters: a member can save up to 10 named filter sets and reopen them later.

-- ---------------------------------------------------------------------------
-- Match score
-- ---------------------------------------------------------------------------

/*
 * Compatibility of two listings, 0..100, or null when nothing is comparable. A condition counts
 * only when both sides answered it (null = not comparable). The rules are deliberately lenient:
 * "any"/"flexible"/"discuss" fit everything, and only opposite answers clash.
 */
create function public.match_score(mine public.listings, theirs public.listings) returns integer
language sql immutable set search_path = '' as $$
  select case when mine.id is null or count(c.ok) = 0 then null
    else round(100.0 * count(*) filter (where c.ok) / count(c.ok))::integer end
  from (values
    -- children: the owner does not want a partner with children
    (case when mine.has_children is not null
      then not (theirs.partner_children = 'no_children' and mine.has_children)
        and not (mine.partner_children = 'no_children' and coalesce(theirs.has_children, false)) end),
    -- pets and allergies, both ways
    (not (cardinality(theirs.pets) > 0 and mine.pet_allergy)
      and not (cardinality(mine.pets) > 0 and theirs.pet_allergy)),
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

-- Result rows carry the score. map_listing_cards keeps the 5-argument form (no score).
alter type public.listing_summary add attribute match_percent integer;

-- Cards (map and search) list only approved photos in the owner's folder, and count only those,
-- so a card never points at a photo other members cannot load (T27). Stable: it reads photo_reviews.
create function public.to_listing_summary(
  l public.listings, p_age_band public.age_band, p_languages text[], p_dist double precision,
  p_trusted boolean, p_match integer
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
    p_match)::public.listing_summary
  from (select array(select p from unnest(l.photo_paths) p
                     where (storage.foldername(p))[1] = l.owner_id::text
                       and public.is_photo_approved('listing-photos', p)) as paths) shown;
$$;

create or replace function public.to_listing_summary(
  l public.listings, p_age_band public.age_band, p_languages text[], p_dist double precision, p_trusted boolean
) returns public.listing_summary
language sql stable set search_path = '' as $$
  select public.to_listing_summary(l, p_age_band, p_languages, p_dist, p_trusted, null);
$$;

-- search_listings: same parameters, now with the score and sort 'best_match'. Photo paths and
-- coordinates stay null in search (T27).
create or replace function public.search_listings(
  p_country text default null,
  p_city text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_km integer default null,
  p_age_bands public.age_band[] default null,
  p_has_children boolean default null,
  p_i_have_children boolean default null,
  p_no_pets boolean default null,
  p_no_smoking boolean default null,
  p_languages text[] default null,
  p_living public.living_arrangement[] default null,
  p_move_in public.move_in_timeline[] default null,
  p_sort text default 'newest',
  p_limit integer default 20,
  p_offset integer default 0
)
returns setof public.listing_summary
language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  radius integer := case when p_radius_km is null then null else greatest(p_radius_km, 10) end;
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 30);
  off integer := least(greatest(coalesce(p_offset, 0), 0), 600);
  mine public.listings;
begin
  if p_sort not in ('newest', 'nearest', 'age', 'best_match') then
    raise exception 'invalid_sort' using errcode = '22023';
  end if;

  -- The searcher's own listing, whatever its status: a draft still says what she is like.
  select l.* into mine from public.listings l where l.owner_id = viewer;

  return query
  select (public.to_listing_summary(v.listing, v.owner_age_band, v.owner_languages, v.dist, false, m.score)).*
  from public.visible_listings(viewer, p_country, p_city, p_lat, p_lng, p_age_bands, p_has_children,
    p_i_have_children, p_no_pets, p_no_smoking, p_languages, p_living, p_move_in) v
  cross join lateral (select public.match_score(mine, v.listing) as score) m
  where radius is null or (v.dist is not null and v.dist <= radius)
  order by
    case when p_sort = 'best_match' then m.score end desc nulls last,
    case when p_sort = 'nearest' then v.dist end asc nulls last,
    case when p_sort = 'age' then v.owner_age_band end asc nulls last,
    (v.listing).published_at desc,
    (v.listing).id
  limit lim offset off;
end $$;

-- ---------------------------------------------------------------------------
-- Saved filters
-- ---------------------------------------------------------------------------

create table public.saved_filters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  -- The client's filter set as JSON; the app validates its shape when reopening it.
  filters jsonb not null check (jsonb_typeof(filters) = 'object' and octet_length(filters::text) <= 4000),
  created_at timestamptz not null default now()
);

create index saved_filters_owner_idx on public.saved_filters (owner_id, created_at desc);

alter table public.saved_filters enable row level security;

create policy saved_filters_own on public.saved_filters for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

revoke all on public.saved_filters from public, anon, authenticated;
grant select, delete on public.saved_filters to authenticated;
grant insert (name, filters), update (name, filters) on public.saved_filters to authenticated;

-- At most 10 per member. The lock serialises concurrent inserts by the same member.
create function public.limit_saved_filters() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('saved_filters:' || new.owner_id::text, 0));
  if (select count(*) from public.saved_filters f where f.owner_id = new.owner_id) >= 10 then
    raise exception 'saved_filters_limit' using errcode = '54000';
  end if;
  return new;
end $$;

create trigger saved_filters_limit before insert on public.saved_filters
  for each row execute function public.limit_saved_filters();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.match_score(public.listings, public.listings) from public, anon, authenticated;
revoke all on function public.to_listing_summary(
  public.listings, public.age_band, text[], double precision, boolean, integer
) from public, anon, authenticated;
revoke all on function public.limit_saved_filters() from public, anon, authenticated;
