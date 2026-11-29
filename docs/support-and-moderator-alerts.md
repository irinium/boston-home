# Support contact and moderator alerts

Two parts that together keep the 24-hour response target for serious reports and give members a way to reach a person (App Store guideline 1.2).

## Help and support screen

`/support` (`src/features/support`) is open to guests and members. It is linked from the sign-in screen (next to the Terms and the Privacy Policy) and from the Account screen. It shows:

- what to do when she feels unsafe: call 112 first, then Report on the listing or the request; serious reports are reviewed within 24 hours. It links the safety tips.
- where the account tools are (profile, notifications, data export, deletion).
- the support address, with a button that opens a prefilled email. The email carries only the app version and the platform, never account data. If no mail app opens, the address stays on screen to copy.

The address comes from `EXPO_PUBLIC_SUPPORT_EMAIL` (see `.env.example`). Without a valid address the screen says that support is not set up, so a misconfigured build is easy to spot. Use the same address as the support URL in App Store Connect and Play Console (T43).

## Moderator alerts

Migration `supabase/migrations/20270201000000_moderator_alerts.sql`, Edge Function `moderator-alerts`, logic in `supabase/functions/_shared/moderator-alerts.ts`.

- A serious report (`is_serious_report_reason`: `is_man`, `threat`, `stalking`, `underage`) queues a `new_report` alert in the same transaction.
- `queue_overdue_report_alerts()` queues one `overdue_report` reminder for each serious report still `open` or `reviewing` 18 hours after it was filed (`report_reminder_after()`); the deadline is `report_response_target()`, 24 hours.
- Each report gets each kind at most once. An alert whose report was resolved or dismissed before sending is dropped.
- Recipients are every staff account in `admin_users` with an email address that is not suspended. With no recipient nothing is claimed, so alerts wait until a moderator exists.
- The email (Ukrainian, then English) names no member, reason, text or id: only that a serious report is waiting, since when and by when to respond (in UTC), and the admin panel link.
- `claim_moderator_alerts` locks alerts for 10 minutes. `finish_moderator_alerts` marks them sent or retries after 2, 4, 8 and then every 15 minutes. An alert never gives up while its report is open or reviewing; it is dropped once the report is handled. An alert counts as sent only when every moderator got it, so a retry may reach someone twice. Sent alerts are pruned after 7 days.
- `health_report()` gains `moderator_alert_backlog`: alerts for open reports still unsent 15 minutes after they were queued. The health check raises it as an error, whatever the cause (the function is not running, email fails, or no moderator has an address).
- The function is wrapped in `withErrorReporting`, so crashes reach Sentry like the other functions.
- pg_cron runs `moderator-alerts` every minute: it queues reminders, then calls the function only when something is due.
- The table and every function are service-role only.

Tests: `supabase/tests/200_moderator_alerts.sql` and `supabase/functions/_shared/moderator-alerts.test.ts`.

### Setup

1. Make sure each moderator's staff account has an email address in Supabase Auth (they sign in with it already).
2. Deploy: `supabase functions deploy moderator-alerts --no-verify-jwt`.
3. Secrets: `supabase secrets set MODERATOR_ALERTS_SECRET=<random> ADMIN_PANEL_URL=https://<admin panel>`. It uses the same `RESEND_API_KEY` and `EMAIL_FROM` as transactional emails.
4. Vault: `select vault.create_secret('<same random>', 'moderator_alerts_secret');` (`project_url` is already there for the other jobs).
5. Check: file a test report with reason `threat` from a test account; every moderator gets the email within a minute. Resolve the report in the panel afterwards.

Monitor `select count(*) from moderator_alerts where sent_at is null and created_at < now() - interval '15 minutes'`: above 0 means alerts are not going out (no moderator address, a missing secret or the email provider).
