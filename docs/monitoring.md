# Monitoring and crash reports (T47)

Errors from the app and the Edge Functions go to one Sentry project in the EU region (data stored in
Germany). Everything is off until a DSN is set, so local runs and tests send nothing.

## What is reported

| Source | How | What a report contains |
|---|---|---|
| App crashes and unhandled JS errors | `@sentry/react-native`, started in `src/app/_layout.tsx` by `startCrashReports()` (`src/lib/monitoring.ts`) | error type and message, stack, app version, device model and OS, breadcrumbs (screens, taps, requests) without their data |
| Edge Function exceptions | every entry point is wrapped in `withErrorReporting()` (`supabase/functions/_shared/error-report.ts`); no SDK, one HTTP envelope per event | function name, error type, message and stack |
| Background jobs and queues | `health-check` (every 5 minutes, pg_cron) reads `public.health_report()` and raises one alert per problem (`_shared/health.ts`) | job names and counts |
| A health check that does not run | the same function checks in to a Sentry cron monitor (`health-check`, `*/5 * * * *`, 5 minutes margin) | ok or error |

An exception caught by `withErrorReporting()` is answered with a plain `500 {"error":"internal"}`, so no stack
or internal message reaches the client. Responses a function returns itself (its own 4xx and 5xx) are not reported.

**No personal data.** `sendDefaultPii` is off, so no IP address. The app removes the user, request and extra data
from every event and the data of every breadcrumb. Messages, exception texts and stacks on both sides go through
the same `scrub()` (a test keeps the two copies in step): email addresses, bearer tokens, UUIDs (account, listing,
request ids) and long tokens (JWTs, API keys, push and purchase tokens) are replaced. No request body or header is
ever attached. There is no performance tracing, session replay or user feedback.

**Native crashes.** A native crash (iOS or Android) is sent by the native SDK the next time the app starts and never
passes through the JS `beforeSend`. So the native layers collect nothing that would need scrubbing: their own
breadcrumbs (HTTP requests with URLs, system and lifecycle events), failed-request capture, screenshots and view
hierarchy are off (`NATIVE_PRIVACY` in `src/lib/monitoring.ts`). Breadcrumbs recorded in JS still reach native
crashes, after `beforeBreadcrumb` has scrubbed them, and no user is ever set. What remains is the native exception
and stack, the app version and the device; Sentry's server-side scrubbing rules (setup step 2) are the backstop for
exception texts.

## Health checks

`public.health_report()` (service role only) returns counts and job names only:

| Check | Alert when | Level |
|---|---|---|
| `cron:<job>` | a pg_cron job failed in the last 15 minutes (last error, scrubbed, attached) | error |
| `stale_room_closures` | a video room is still open 5 minutes after its meeting ended (privacy) | error |
| `push_backlog` | a push is overdue by more than 10 minutes | error |
| `email_backlog` | an email with attempts left is overdue by more than 10 minutes | error |
| `email_failed` | an email used up its attempts in the last day | warning |
| `photo_hash_backlog` | a new photo was not hashed after 10 minutes | warning |
| `moderator_alert_backlog` | a serious-report alert is unsent 15 minutes after it was queued (report still open) | error |

Each check has a stable fingerprint (`health`, `<check>`), so repeats group into one Sentry issue. The run checks in
as an error when any error-level problem was found, and the cron monitor alerts when a run is missed. Thresholds
are in `THRESHOLDS` in `_shared/health.ts`.

## Setup (Iryna)

1. Create a Sentry organization in the **EU region** (sentry.io → data storage location: EU), accept the DPA
   (Settings → Legal & Compliance), and create one React Native project. Set data retention to 90 days or less.
2. In the project: Settings → Security & Privacy → turn on *Data Scrubber*, *Use Default Scrubbers* and *Prevent
   Storing of IP Addresses*, and add *Advanced Data Scrubbing* rules on `$string`: Mask *Email addresses*, and
   Replace a regex for ids `[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}` and one for
   long tokens `[A-Za-z0-9_-]{32,}`. These apply to native crash reports too.
3. Before the DSN goes into a store build: make one native crash in a development build (Sentry's `nativeCrash()`
   from a debug screen) and check in Sentry that the event has no user, URL or IP.
4. Alerts: Alerts → Create alert → *Issues*: notify by email for every new issue; and *Cron monitors*:
   `health-check` appears after the first run, alert on failed or missed check-ins.
5. App: `EXPO_PUBLIC_SENTRY_DSN=<DSN>` in the EAS environment (it is a public key, safe in the app).
6. Edge Functions: `supabase secrets set SENTRY_DSN=<DSN> HEALTH_CHECK_SECRET=<random>` (optional
   `SENTRY_ENVIRONMENT`, default `production`, and `SENTRY_RELEASE`), then deploy every function again so
   they pick up the wrapper, and `supabase functions deploy health-check --no-verify-jwt`.
7. Vault (read by the cron job, next to `project_url`): `select vault.create_secret('<same random>', 'health_check_secret');`

## Not done yet

- **Readable native stacks and source maps.** The `@sentry/react-native/expo` config plugin and the upload of
  source maps and debug symbols need a Sentry auth token in EAS. Until then JS stacks are minified in release
  builds. Add the plugin to `app.json` and `SENTRY_AUTH_TOKEN` to EAS when the account exists.
- Native crashes are reported only from a development or store build, not in Expo Go.
