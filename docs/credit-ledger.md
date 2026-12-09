# Credit ledger

Credits live only in `credit_ledger` on the server; a balance is the sum of its rows. Database functions write it through one small API, and the database itself keeps every spend and every refund to one row.

- **`spend_credit(user, reason, ref, amount = 1)`** takes credits for a request (`request_sent`, ref = request id) or a repeat meeting (`meeting_booked`, ref = meeting id). It takes the user's credits lock (shared with `grant_purchase` and `lock_purchase`), refuses a spend the balance does not cover (`insufficient_credits`) and a second spend of the same ref (`already_spent`).
- **`refund_credit(ref, reason)`** gives a spend back to the user who paid it. Request spends take `refund_declined`, `refund_expired` or `refund_withdrawn`; meeting spends take `refund_meeting_cancelled` or `refund_meeting_missed` (another pairing raises `refund_reason_mismatch`). It returns `false` when nothing was spent on the ref or the spend was already refunded, so every path that ends a request or a meeting can simply call it. `refund_request_credit` is kept as its name for request refunds.
- **`post_credit(user, delta, reason, ref)`** writes every other entry: store purchases, store refunds (which may leave a negative balance), reversed refunds, gifts and adjustments. It refuses spend and refund-of-spend reasons.

Guarantees in the schema:

- `credit_ledger_ref_reason_once`: one row per (ref, reason) for `purchase`, `request_sent` and `meeting_booked` only (an allow-list). Store refunds and reversed refunds are left out, because one purchase can be refunded, reversed and refunded again; they stay exactly-once by the status of the `credit_purchases` row, changed under its lock. Gifts, bonuses and adjustments may repeat for one ref.
- `credit_ledger_refund_once`: one refund per spend, whatever the reason, so a request is never refunded as both declined and expired, nor a meeting as both cancelled and missed.

None of the three functions is callable by clients. `supabase/tests/250_credit_ledger_api.sql` fails when any other database function writes to `credit_ledger`, so a new spend or refund path has to use the API.
