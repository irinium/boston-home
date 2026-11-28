# Requests and credits

- **Requests.** No contact details before the video meeting: phone numbers, emails, links and messenger names are rejected in the database (`contains_contact_info`) and highlighted in the app. Daily limits: 3 requests for new accounts, 10 for others.
- **Credits.** Kept only in a server-side ledger. A credit is refunded when a request is declined, expires after 7 days, or is withdrawn.
- **Release condition:** turn on `paid_requests_enabled` only once credit purchases (#7) are live; until then nobody could top up.
