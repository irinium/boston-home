-- Hide my listing in my country (T21). An owner can hide her listing from searchers located in
-- chosen countries, where households like hers may be persecuted.
--
-- Where a searcher is located: the country of the network request (the `cf-ipcountry` header
-- that Supabase's edge passes to PostgREST). Only a real ISO code counts: `XX` (unknown), `T1`
-- (Tor) and anything else mean unknown. The listing is shown only when that network country is
-- known and not hidden. The searcher's own listing country can only hide, never reveal: she
-- writes it herself. When in doubt, protect the owner. A VPN can still evade the network check,
-- so the app tells owners this lowers the risk but does not remove it.
--
-- The rule plugs into listing_visible_to(viewer, listing), the single place for per-owner
-- visibility rules (search, the map, the RLS policy and requests all call it).

create function public.valid_country_codes(p_codes text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(p_codes) <= 30
    and not exists (select 1 from unnest(p_codes) c where c is null or c !~ '^[A-Z]{2}$');
$$;

alter table public.listings
  add column hidden_in_countries text[] not null default '{}'
  check (public.valid_country_codes(hidden_in_countries));

grant insert (hidden_in_countries) on public.listings to authenticated;
grant update (hidden_in_countries) on public.listings to authenticated;

-- The network country of the current request, or null when it is unknown or not a country.
create function public.request_country() returns text
language sql stable set search_path = '' as $$
  select case when c ~ '^[A-Z]{2}$' and c <> 'XX' then c end
  from (select upper(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'cf-ipcountry') as c) h;
$$;

-- Hidden unless the network country is known and not hidden, and her own listing (if any) is
-- not in a hidden country either.
create function public.hidden_by_country(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select cardinality(l.hidden_in_countries) > 0
    and (public.request_country() is null
      or public.request_country() = any (l.hidden_in_countries)
      or exists (select 1 from public.listings mine
        where mine.owner_id = p_viewer and upper(mine.country_code) = any (l.hidden_in_countries)));
$$;

-- Per-owner rules for who may see a listing (beyond status, trust and blocks). Keeps the
-- owner's request rules (#15) and her publishing consent (#18) and adds the country rule.
create or replace function public.listing_visible_to(p_viewer uuid, l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.request_policy_allows(p_viewer, l)
    and public.has_listing_consent(l.owner_id)
    and not public.hidden_by_country(p_viewer, l);
$$;

-- RLS: the country rule applies even to members who already sent a request (safety first).
create or replace function public.listing_open_to_me(l public.listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.listing_visible_to(auth.uid(), l)
    or (not public.hidden_by_country(auth.uid(), l)
      and exists (select 1 from public.connection_requests r
        where r.listing_id = l.id and r.requester_id = auth.uid() and r.status in ('pending', 'accepted')));
$$;

-- Search, the map, new requests (send_connection_request and its trigger) already call
-- listing_visible_to, so they pick the rule up from the function above.

revoke all on function public.request_country() from public, anon, authenticated;
revoke all on function public.hidden_by_country(uuid, public.listings) from public, anon, authenticated;
revoke all on function public.listing_visible_to(uuid, public.listings) from public, anon, authenticated;
-- used in the listings check constraint
grant execute on function public.valid_country_codes(text[]) to authenticated;
