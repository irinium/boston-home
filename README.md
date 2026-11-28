# Boston Home

An app for women looking for a partner for a Boston marriage: a shared home, household and children.
Product plan: [Boston: product and architecture plan (MVP)](https://claude.ai/artifact/GWWizSAggS3RGyDMuP442g) (in Ukrainian).

**Stack:** Expo (React Native) + TypeScript, Supabase (Postgres, Auth, Storage, Edge Functions).

## Layout

| Part | Where |
|---|---|
| Screens (Expo Router) | `src/app/` |
| Supabase client, API, contact filter | `src/lib/` |
| Translations (uk, en) | `src/i18n/` |
| Database schema, RLS, server functions | `supabase/migrations/` |
| Database tests | `supabase/tests/`, `scripts/test-db.sh` |
| Edge Functions | `supabase/functions/` |
| Moderation panel (web, Vite + React) | `admin/` (see `admin/README.md`) |

### Security principles

- **Minimal data.** Pseudonym, photos, age band, approximate city. No phone numbers, documents or birthdates. Sign in with Apple requests neither name nor email.
- **Row Level Security on every table.** Clients get only the columns they need. Verification status, suspension, credits, and request and meeting states change only through server functions or the service role.
- **Showcase for guests.** `search_listings` returns only text and conditions to guests and accounts without a profile photo: no photos, no coordinates.
- **Selfie check is a switch.** At launch `app_settings.selfie_verification_required` is off: a profile photo is enough to publish and send requests, and the mandatory video call before any contact exchange is the identity check. Turning the switch on later (after the Didit integration) requires a passed selfie check instead. The search radius is at least 10 km, distance is returned as a band, and page size is capped.
- **Location.** Coordinates are snapped to a ~5 km grid with a fixed per-listing offset. The exact point is never stored.
- **Photos.** Re-encoded before upload (which strips EXIF/GPS) and kept in private buckets, served through links that expire after 5 minutes.
- **Requests.** No contact details before the video meeting: phone numbers, emails, links and messenger names are rejected in the database (`contains_contact_info`) and highlighted in the app. Daily limits: 3 requests for new accounts, 10 for others.
- **Reports.** A report automatically blocks the reported person. A report of "this is a man", threats or stalking from someone who interacted with the account suspends it at once; strangers need several distinct reports, so one malicious report cannot take down an honest listing.
- **Meetings.** Each booking reserves a 60-minute window; it is the gap between meetings and does not limit the call. The database offers only free starts (`bookable_starts`), rejects overlapping free time, and marks meetings completed 12 hours after the start (`complete_past_meetings`, scheduled with pg_cron every 30 minutes).
- **Repeat meetings.** The first meeting of a request is covered by the request's credit. After the pair has met (12 hours after a start; a started meeting cannot be cancelled), each further booking costs the requester 1 credit (`meeting_cost`). The app shows the price (`meeting_price`) and asks first. The credit comes back if the meeting is cancelled before the start, or later by a block or by suspending the other woman.
- **Pausing a listing.** When a listing stops being active (paused or unpublished by its owner, hidden by a moderator), its open requests are declined, the senders get their credit back and meetings booked through them are cancelled. The editor warns the owner before she pauses.
- **Release condition:** turn on `paid_requests_enabled` only once credit purchases (#7) are live; until then nobody could top up.
- **Location permission.** Foreground only and approximate: Android's precise and background location permissions (and `SYSTEM_ALERT_WINDOW`) are blocked in `app.json`.
- **Credits.** Kept only in a server-side ledger. A credit is refunded when a request is declined, expires after 7 days, or is withdrawn.

## Running

```bash
cp .env.example .env.local   # fill in the Supabase project URL and anon key
npm install
npx expo start
```

Sign in with Apple works only in a development build (`npx expo run:ios` or `eas build --profile development`), not in Expo Go.

## Checks

```bash
npm run typecheck
npx expo lint
npm test                # unit tests (Jest + React Native Testing Library)
npm run test:coverage   # same, fails below 80% statements/branches/functions/lines
npm run test:db         # migrations + 70 security checks on a local PostgreSQL
```

`test:db` needs PostgreSQL 14+ (`PGHOST`, `PGPORT`, `PGUSER` in the environment).

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests with the coverage gate, and the database tests on every pull request.

## Video meetings

`supabase/functions/meeting-join` checks in the database that the caller is a participant, the room is open (from 10 minutes before the start until 12 hours after) and nobody is blocked or suspended. It then creates a private two-person Daily room on first join and returns a personal token link. Calls have no time limit: neither the room nor the token ejects anyone. Recording and screen sharing are off.

- **Ending access.** Cancelling a meeting (by either woman, by a block, or because an account is suspended, which cancels her meetings) queues its room in `video_room_closures`. `supabase/functions/video-cleanup` runs every minute and deletes the room at Daily, which ejects anyone still in the call. Join tokens expire 15 minutes after issue, so a link copied from browser history is soon useless.
- **Errors.** Known database codes answer 403/404 with the code; anything else answers 500 and is logged. Daily failures answer 502 `video_unavailable`. If both women create the room at once, the loser reads it again.
- **Code layout.** The use cases live in `supabase/functions/_shared/video.ts` behind small ports (database, Daily, clock, log) and are unit-tested in Jest; the `index.ts` files only wire Supabase and `fetch`.
- **Chat (product decision).** Daily's in-call chat is on and is not filtered by `contains_contact_info`: exchanging contacts during or after the call is the users' own responsibility. Before joining, the app shows a safety warning (as marketplaces and dating apps do): contacts at your own risk, no documents or address, never send money. Reports still work on the person.
- **Privacy policy.** Daily.co (Daily Co., Inc.) is a data processor for video and audio; nothing is recorded. It must be named in the privacy policy with its DPA.
- **Room names.** Clients cannot read `meetings.video_room_name`, but a participant sees her room's name in the join URL. That is harmless: the room is private and needs a token. `meeting_for_join` stays service-role only because it takes the user id as a parameter; granted to clients, anyone could act as any participant.
- **Who may meet.** `can_meet(a, b)` (neither suspended, no block between them) guards booking, the free-time list and joining. A suspension (often for safety) also cancels her scheduled meetings, declines requests to her listing (the other women get their credit back) and withdraws the requests she sent; lifting it restores nothing; deleting a meeting (account deletion) closes its room too.

### Release checks

- Camera and microphone inside the in-app browser (`expo-web-browser`) work on a real iPhone (SFSafariViewController) and Android phone (Custom Tabs). Fallback if not: the system browser, or the Daily React Native SDK in a development build.
- The Vault secrets `project_url` and `video_cleanup_secret` exist and match `VIDEO_CLEANUP_SECRET`. A missing secret makes the cron job fail in `cron.job_run_details`; a wrong one makes the function answer 401.
- Monitoring alerts when `select public.stale_room_closures()` (service role) is above 0: rooms of cancelled or blocked meetings still open after 5 minutes.

Setup: create a Daily account (10,000 participant minutes a month are free), then:

```bash
supabase secrets set DAILY_API_KEY=... VIDEO_CLEANUP_SECRET=<random>
supabase functions deploy meeting-join
supabase functions deploy video-cleanup --no-verify-jwt
```

and in the SQL editor store the two Vault secrets the cron job reads: `select vault.create_secret('https://<project>.supabase.co', 'project_url'); select vault.create_secret('<same random>', 'video_cleanup_secret');`

## Moderation

Moderators use the separate web panel in `admin/`, with staff accounts (rows in `admin_users`), an emailed code and a TOTP second factor. Each `admin_*` RPC requires an unsuspended admin with an `aal2` session, refuses self-moderation, and writes the action with its reason to the append-only `moderation_log`. Unsuspending never removes blocks, and a hidden listing cannot be deleted by its owner. See `admin/README.md`.

New photos wait in a review queue before other members see them, and duplicates across accounts are flagged by perceptual hash. Deploy the hasher with `supabase functions deploy photo-hash --no-verify-jwt`, set its secret with `supabase secrets set PHOTO_HASH_SECRET=<random>`, and store the same value in Vault: `select vault.create_secret('<same random>', 'photo_hash_secret');`. Monitor `select count(*) from photo_reviews where status = 'pending' and phash is null and hash_attempts = 0 and created_at < now() - interval '10 minutes'`: above 0 means the hasher is not running.

## Push notifications

Pushes never show a name, city, message or time: only a generic line such as "You have a new request". Triggers on requests and meetings add rows to `notification_outbox` (never HTTP); `supabase/functions/notify`, run every minute by pg_cron, sends them through Expo and checks again at send time that the event still matters (no block, nobody suspended, still pending or scheduled, push not switched off). Device tokens are bound to the Supabase Auth session that registered them, so any sign-out stops pushes to that phone.

Setup:

1. `npx eas-cli@latest init` (adds `extra.eas.projectId`), and add APNs and FCM v1 credentials in EAS.
2. Turn on **enhanced push security** for the Expo project and create an access token. It is required: without it anyone holding a device token could send any text as Boston Home.
3. Deploy:

```bash
supabase secrets set NOTIFY_SECRET=<random> EXPO_ACCESS_TOKEN=<expo access token>
supabase functions deploy notify --no-verify-jwt
```

and in the SQL editor: `select vault.create_secret('<same random>', 'notify_secret');` (`project_url` is shared with video-cleanup). For local runs, `EXPO_PUSH_URL` points the function at a stub.

## Next

- Selfie verification (Didit: liveness + face match) through an Edge Function and webhook, then turn on `selfie_verification_required`.
- Credit purchases (StoreKit / Google Play Billing, receipts verified on the server).
- Map view of listings (approximate points).
