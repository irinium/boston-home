# Local stack and testable backend

A full Supabase on your machine (Postgres with pg_cron, pg_net and Vault, Auth, Storage, the API and the Edge Functions), with test accounts and stand-ins for the paid third-party APIs. Nothing here touches the hosted project. It is what QA's API, web and simulator layers run against (T13).

## What is where

| Part | Where |
|---|---|
| Stack settings (ports, Auth, which functions skip the JWT check) | `supabase/config.toml` |
| Test accounts and the Vault secrets for pg_cron | `supabase/seed.sql` (local only, `supabase db push` never runs it) |
| Function secrets and stub URLs | `supabase/functions/.env.example`, copied to `supabase/functions/.env` (git-ignored) |
| Stand-in for Daily, Expo push and Resend | `scripts/stub-services/` (`npm run stub:services`) |
| Tests of the pg_cron jobs on the real extensions | `supabase/stack-tests/`, `scripts/test-stack.sh` (`npm run test:stack`) |
| Email and password sign-in for the test accounts | `src/features/auth/dev-password-sign-in.tsx` |

## Start it

Needs Docker and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) (2.62 or later).

```bash
supabase start                        # migrations + seed; prints the API URL and keys
npm run stub:services                 # second terminal: fake Daily, Expo push and Resend on :54330
cp supabase/functions/.env.example supabase/functions/.env
supabase functions serve --env-file supabase/functions/.env   # third terminal
```

- Studio: http://127.0.0.1:54323. Mailpit (every email Auth sends, such as sign-in codes): http://127.0.0.1:54324.
- `supabase db reset` re-applies every migration and the seed, which is the quickest way back to a clean state.
- Realtime is switched off in `config.toml` because the app uses no Realtime channels.

## The app against it

In `.env.local`:

```bash
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321      # Android emulator: http://10.0.2.2:54321; a phone: http://<your LAN IP>:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<Publishable key from `supabase start`>
EXPO_PUBLIC_DEV_PASSWORD_SIGN_IN=true
```

The sign-in screen then shows a **Test account (local build only)** form. Sign in with:

| Email | What it is |
|---|---|
| `new@local.test` | a new account with no profile, so every onboarding step shows |
| `member@local.test` | a trusted member: profile, approved photo, rules and listing consent given |
| `owner@local.test` | a second trusted member, to send requests between the two |
| `moderator@local.test` | a staff account for the admin panel and moderator alerts (staff are never members) |

The password for all of them is `local-password-1`. The seeded photos have no image file behind them, so the app shows the empty avatar until you upload one.

The form needs all three of these, so it can never appear in a store build or against the hosted project (`src/features/auth/domain/dev-sign-in.ts`):

1. a development build (`__DEV__`; it is false in every release build),
2. `EXPO_PUBLIC_DEV_PASSWORD_SIGN_IN=true`,
3. a Supabase URL on this machine or the local network (`localhost`, `127.0.0.1`, `10.0.2.2`, `*.local` or a private 10/172.16–31/192.168 address).

Never give an account on the hosted project a password: the members there sign in with Apple, Google or an email code only (docs/sign-in.md).

## Third-party APIs

Every Edge Function reads the base URL of the services it calls from its environment. Empty means the real service. Locally they point at the stub server:

| Service | Env var | Real default |
|---|---|---|
| Daily (video rooms) | `DAILY_API_URL` | `https://api.daily.co/v1` |
| Expo push | `EXPO_PUSH_URL` | `https://exp.host/--/api/v2/push/send` |
| Resend (email) | `RESEND_API_URL` | `https://api.resend.com/emails` |
| App Store Server API | `APP_STORE_API_URLS` | production and sandbox hosts (docs/credit-purchases.md) |
| Google Play, Google OAuth, Google certs | `PLAY_API_URL`, `GOOGLE_OAUTH_TOKEN_URL`, `GOOGLE_CERTS_URL` | Google's hosts |
| DeviceCheck, Play Integrity | `DEVICECHECK_API_URL`, `PLAY_INTEGRITY_API_URL` | Apple's and Google's hosts (docs/device-integrity.md) |

The stub server (`npm run stub:services`, port 54330 or `STUB_PORT`) answers Daily (create, read and delete rooms; meeting tokens), Expo push (an `ok` ticket for each message) and Resend (accepted). It keeps every request it gets: `GET http://127.0.0.1:54330/requests` lists them and `DELETE` clears them, so an API test can check that an email or a push went out and what it said.

## Scheduled jobs

The pg_cron jobs run on the local database as they do in production. The seed puts the Vault secrets in place (`project_url` points at the API gateway's container, and each secret matches `supabase/functions/.env.example`), so while `supabase functions serve` is running, `notify`, `send-emails`, `video-cleanup` and the rest are called every minute just as on the hosted project.

## Tests on the real extensions

`npm run test:db` runs the database tests on plain PostgreSQL, where pg_cron, pg_net and Vault do not exist, so the scheduled jobs are never created there. `npm run test:stack` (`scripts/test-stack.sh`) runs `supabase/stack-tests/*.sql` against the local stack's database instead, in one transaction that is rolled back. It checks:

- the migrations schedule exactly the expected jobs, with their schedules, active and as `postgres` (a new, renamed or dropped job has to be added to `010_cron_jobs.sql` on purpose)
- without the Vault secrets, the jobs that call a function fail with a clear message (so health-check reports them) instead of posting to a broken URL
- with the secrets, every job runs, health-check posts to its function with its own secret, and the others post only when there is work (send-emails is checked with an email due)

CI's `stack` job (`.github/workflows/ci.yml`) starts the database with `supabase db start`, which also applies the seed, and runs `scripts/test-stack.sh` on every pull request. The database for the stack tests only needs `supabase db start`. To point the script at another database, set `STACK_DB_URL`.
