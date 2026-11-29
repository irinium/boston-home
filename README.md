# Boston Home

An app for women looking for a partner for a Boston marriage: a shared home, household and children.
Product plan: [Boston: product and architecture plan (MVP)](https://claude.ai/artifact/GWWizSAggS3RGyDMuP442g) (in Ukrainian).

**Stack:** Expo (React Native) + TypeScript, Supabase (Postgres, Auth, Storage, Edge Functions).

## Layout

| Part | Where |
|---|---|
| Screens (Expo Router) | `src/app/` |
| Features (domain logic + native adapters) | `src/features/` |
| Local native modules | `modules/` |
| Supabase client, API, contact filter | `src/lib/` |
| Translations (uk, en) | `src/i18n/` |
| Database schema, RLS, server functions | `supabase/migrations/` |
| Database tests (one file per feature, see `supabase/tests/README.md`) | `supabase/tests/`, `scripts/test-db.sh` |
| Feature docs | `docs/` |
| Edge Functions | `supabase/functions/` |
| Moderation panel (web, Vite + React) | `admin/` (see `admin/README.md`) |

## Features

Each feature is documented in its own file in `docs/`:

| Feature | Doc |
|---|---|
| Linked accounts (duplicate detection) | [docs/account-links.md](docs/account-links.md) |
| Suspicious behaviour signals | [docs/behaviour-signals.md](docs/behaviour-signals.md) |
| Credit packs bought in the app (App Store, Google Play) | [docs/credit-purchases.md](docs/credit-purchases.md) |
| Community rules and listing consent (sign-up gate) | [docs/community-rules.md](docs/community-rules.md) |
| Data export and legal pages (privacy policy, terms) | [docs/data-export.md](docs/data-export.md) |
| Data retention (ended requests, inactive accounts) | [docs/data-retention.md](docs/data-retention.md) |
| Device integrity, rate limits and device bans | [docs/device-integrity.md](docs/device-integrity.md) |
| Google Maps keys and billing | [docs/google-maps.md](docs/google-maps.md) |
| Listings, search and the guest showcase | [docs/listings.md](docs/listings.md) |
| Map of listings | [docs/map.md](docs/map.md) |
| Meeting scheduling and repeat meetings | [docs/meetings.md](docs/meetings.md) |
| Monitoring, crash reports and health checks | [docs/monitoring.md](docs/monitoring.md) |
| Moderation and photo moderation | [docs/moderation.md](docs/moderation.md) |
| Product analytics without trackers | [docs/product-analytics.md](docs/product-analytics.md) |
| Push notifications without names | [docs/push-notifications.md](docs/push-notifications.md) |
| Reports | [docs/reports.md](docs/reports.md) |
| Who may send me requests | [docs/request-controls.md](docs/request-controls.md) |
| Connection requests and credits | [docs/requests.md](docs/requests.md) |
| Security principles that hold across the app | [docs/security.md](docs/security.md) |
| Sign-in: Apple, Google and a one-time code by email | [docs/sign-in.md](docs/sign-in.md) |
| Transactional emails (T29) | [docs/transactional-emails.md](docs/transactional-emails.md) |
| Video meetings (Daily) | [docs/video-meetings.md](docs/video-meetings.md) |

A new feature gets a new `docs/<feature>.md` and one row in this table, kept in file-name order so that parallel pull requests add rows in different places. Changes to an existing feature go into its file.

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
npm run test:db         # migrations + database behaviour tests on a local PostgreSQL
```

`test:db` needs PostgreSQL 14+ (`PGHOST`, `PGPORT`, `PGUSER` in the environment).

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests with the coverage gate, and the database tests on every pull request.

## Next

- Selfie verification (Didit: liveness + face match) through an Edge Function and webhook, then turn on `selfie_verification_required`.
- Map view of listings (approximate points).
