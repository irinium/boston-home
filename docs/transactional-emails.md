# Transactional emails

Triggers queue rows in `email_outbox`; the `send-emails` Edge Function (pg_cron, every minute, only when
something is due) renders and sends them through the email provider port (`_shared/resend-http.ts`, Resend).
Texts are neutral: no app purpose, no names, no message content.

| Email | When | Can she turn it off? |
|---|---|---|
| Account ready | a new account | no |
| New request | a request to her listing (checked again at send time: still pending, no block, no suspension) | yes: switch on the account screen, or the one-click link (`List-Unsubscribe`) |
| Purchase confirmed | credits bought (`credit_ledger` reason `purchase`) | no |
| Account will be deleted | 12 months without activity: the retention queue (`inactivity_notices_due`, data retention migration). Sending it starts the 6-month grace period (`mark_inactivity_notified`), so an account that was never told is never deleted (D5) | no |
| Account deleted | the auth user is deleted; the address is kept only in that outbox row: pruned 7 days after sending, or after 3 days if it was never sent | no |
| Account suspended | a suspension (skipped if lifted before sending) | no |
| Listing paused | someone other than her paused or hid her listing | no |

Emails go out in the app's language (saved on sign-in). Failures are retried with backoff, at most 5 times.

**Setup (Iryna):**
1. Create the provider account (Resend, EU region, accept the DPA) and verify the sending domain (SPF, DKIM, DMARC).
2. Sign in with Apple hides addresses behind private relay: register the sending domain and `EMAIL_FROM` address in
   Apple Developer → Services → Sign in with Apple for Email Communication, or those emails bounce.
3. `supabase secrets set SEND_EMAILS_SECRET=<random> RESEND_API_KEY=... EMAIL_FROM='Account <account@your-domain>'`
   (optional `EMAIL_REPLY_TO`). Keep the sender name neutral.
4. `supabase functions deploy send-emails --no-verify-jwt` and `supabase functions deploy email-unsubscribe --no-verify-jwt`.
5. Store `send_emails_secret` in Vault (next to `project_url`).

**Retention of the outbox.** `prune_email_outbox()` runs hourly from its own pg_cron job (`prune-email-outbox`), so it works even while the provider is not configured, and after every batch. It deletes sent or skipped rows after 7 days, rows that used up their attempts after 1 day, unsent `account_deleted` rows (the only place an erased account's address remains) after 3 days, and any other unsent row after 30 days.
