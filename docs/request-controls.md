# Who may send me requests

An owner can limit who may send requests to her listing (My profile → "Who may send me requests"). Each rule is off by default.

- **Verified members only** (`requests_verified_only`): only members whose selfie check passed.
- **Within N km** (`requests_max_km`, at least 10): only members whose own active listing is within that distance. The place is self-declared. A point that moved in the last 7 days does not count (`point_changed_at`, which clients cannot write), so a member cannot move her listing next to the owner just to send one request.
- **Met in video** (`requests_met_only`): only members who already had a video meeting in which both women joined the call (decision D1, `met_in_video()` on top of `both_joined`).
- **One place for the rules.** `request_policy_allows` holds the rules, and `listing_visible_to(viewer, listing)` is the single per-owner visibility check. Search, the map, the listings RLS policy, `send_connection_request` and the request trigger all use it.
- A member who does not qualify does not see the listing, and a request fails with `listing_unavailable`, the same error as for a missing listing, before any message checks run.
- A member who already has a pending or accepted request keeps seeing the listing after the owner tightens the rules. After a decline she no longer sees it.
