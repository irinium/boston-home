# Hide my listing in countries

An owner can hide her listing from searchers located in chosen countries (My profile → "Hide my listing in countries"). The list is `listings.hidden_in_countries`: at most 30 upper-case ISO alpha-2 codes.

- **Where a searcher is.** Her location is the network country of the request (`cf-ipcountry`, through `request_country()`). Only a real ISO code counts: `XX`, `T1` (Tor) and anything else mean unknown.
- **When the listing shows.** Only when that country is known and not hidden, and the searcher's own listing country (if she has a listing) is not hidden either. Her own listing country can only hide the listing, never reveal it. When the country is unknown, the listing stays hidden.
- The rule is part of `listing_visible_to`, so it covers search, the map, the listings table and requests. It applies even to members who have an earlier request. `listing_visible_to` keeps the owner's request rules (#15) and her publishing consent (#18) next to it.
- A VPN can still get around the network check, and the screen says so: the setting makes the listing harder to find from those countries, not impossible.
- Verified on the hosted project (2026-11-30): a client-sent `cf-ipcountry` is overwritten by the edge, so a spoofed header cannot reveal the listing.
- **Open question.** Whether the hosted Supabase edge always overwrites a `cf-ipcountry` header sent by the client still has to be checked on the real project. The steps are in PR #17.
