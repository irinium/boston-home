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
| Translations (uk, en), one file per feature | `src/i18n/` |
| Routes, session effects and account sections that features plug into | `src/shell/` |
| Database schema, RLS, server functions | `supabase/migrations/` |
| Database tests (one file per feature, see `supabase/tests/README.md`) | `supabase/tests/`, `scripts/test-db.sh` |
| Feature docs | `docs/` |
| Edge Functions | `supabase/functions/` |
| Moderation panel (web, Vite + React) | `admin/` (see `admin/README.md`) |

## Features

Each feature is documented in its own file in [`docs/`](docs/), named after the feature (for example [`docs/map.md`](docs/map.md)). A new feature adds its own `docs/<feature>.md` and leaves this README unchanged. Changes to an existing feature go into its file.

## Adding a feature without touching shared files

| What | Where |
|---|---|
| Texts in uk and en | its own `src/i18n/<feature>.ts`, plus one import and one entry in `src/i18n/texts.ts` (alphabetical) |
| A screen with a title, guard or modal presentation | one line in `src/shell/routes.ts` (by name) |
| Work for the whole session, such as push registration | one entry in `src/shell/session-effects.tsx` (by key) |
| A section on the account screen | one entry in `src/shell/account-sections.tsx` (by key; `order` sets its place) |
| Database tests | its own `supabase/tests/NNN_<feature>.sql` |

Tests for a feature's screens and sections go in their own files, not in the shared screen tests.

## Running

```bash
npm install
npx expo start
```

The app talks to the hosted Supabase project set in `.env` ([docs/hosted-project.md](docs/hosted-project.md)). Put overrides and optional keys in `.env.local` (see `.env.example`).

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
