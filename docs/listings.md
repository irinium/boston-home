# Listings and search

- **Showcase for guests.** `search_listings` returns only text and conditions to guests and accounts without a profile photo: no photos, no coordinates.
- **Selfie check is a switch.** At launch `app_settings.selfie_verification_required` is off: a profile photo is enough to publish and send requests, and the mandatory video call before any contact exchange is the identity check. Turning the switch on later (after the Didit integration) requires a passed selfie check instead. The search radius is at least 10 km, distance is returned as a band, and page size is capped.
- **Location.** Coordinates are snapped to a ~5 km grid with a fixed per-listing offset. The exact point is never stored.
- **Pausing a listing.** When a listing stops being active (paused or unpublished by its owner, hidden by a moderator), its open requests are declined and meetings booked through them that both have not joined are cancelled. Senders get their request credit back unless the pair has already met. The editor warns the owner before she pauses.
