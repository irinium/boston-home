# Requests and credits

- **Requests.** No contact details before the video meeting: phone numbers, emails, links and messenger names are rejected in the database (`contains_contact_info`) and highlighted in the app. Daily limits: 3 requests for new accounts, 10 for others.
- **Credits.** Kept only in a server-side ledger. A credit is refunded once when a request is declined, expires after 7 days, or is withdrawn. A pause, a listing deletion, a suspension of the owner or a block by the owner declines the open requests and refunds them the same way, except an accepted request of a pair that has already met in a call (D13). When the sender blocks the owner, only her pending requests are refunded: an accepted one cannot be withdrawn, and her block counts as her own cancel (D14).
- **Release condition:** turn on `paid_requests_enabled` only once credit purchases (#7) are live; until then nobody could top up.
