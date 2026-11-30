# Listings and search

- **Showcase for guests.** `search_listings` returns only text and conditions to guests and accounts without a profile photo: no photos, no coordinates.
- **Selfie check is a switch.** At launch `app_settings.selfie_verification_required` is off: a profile photo is enough to publish and send requests, and the mandatory video call before any contact exchange is the identity check. Turning the switch on later (after the Didit integration) requires a passed selfie check instead. The search radius is at least 10 km, distance is returned as a band, and page size is capped.
- **Location.** Coordinates are snapped to a ~5 km grid with a fixed per-listing offset. The exact point is never stored.
- **Pausing a listing.** When a listing stops being active (paused or unpublished by its owner, hidden by a moderator) or is deleted, also with its owner's account (B21), its open requests are declined and meetings booked through them that both have not joined are cancelled. Senders of pending requests always get their credit back; for an accepted request it comes back unless the pair has already met, through this or an earlier request. The editor warns the owner before she pauses.
- **No bulk reads (T27).** The `listings` table is readable only by its owner. Other members read listings only through SECURITY DEFINER functions:
  - `search_listings` never returns photo paths or coordinates.
  - The listing screen gets photo paths from `listing_detail(id)`, which spends the map's daily card budget. Reopening a listing is free.
  - A listing photo is readable only from the owner's folder, only once a moderator approved it, and only for a listing the member opened in the last 24 hours.
  - Cards list and count only approved photos.
  - Report and block work by listing id through `report_listing` and `block_listing_owner`, outside the budget, and never return the owner's id.
