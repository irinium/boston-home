# Hosted Supabase project

The production backend is one Supabase project in the EU region.

| What | Value |
|---|---|
| Project ref | `qzwzlatgefiqnohibilj` |
| API URL | `https://qzwzlatgefiqnohibilj.supabase.co` |
| Publishable key | in `.env` and `admin/.env` |

## App and admin panel

The URL and the publishable key are public (Row Level Security decides what they can reach), so they are committed:

- `.env`: `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` for the Expo app. Expo and EAS Build read it; `.env.local` overrides it, for example to use the local stack (docs/local-stack.md).
- `admin/.env`: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the moderation panel. The build's Content-Security-Policy allows this host.

The `_ANON_KEY` variables take either key format; the project uses the new publishable key (`sb_publishable_...`). The secret key, the service role key, the database password and access tokens never go into the repository.

### Development and production share this project for now

The project has no real members yet, so `npx expo start`, development builds and the admin panel's `npm run dev` use it by default (owner's decision, 2026-11-30). T48 must be done before the first tester joins, not only before launch. It splits environments: a separate staging project (or the local stack) becomes the default for development, and this project is set only in the store build profile. Until then, test data created here is deleted before the first tester joins.

## Applying migrations

The workflow `.github/workflows/deploy-database.yml` (Actions, "Deploy database", Run workflow on `main`) links the project and runs `supabase db push`. By default it is a dry run that lists the pending migrations; tick "apply" to run them. It never pushes `supabase/seed.sql`.

It needs two repository secrets (Settings, Secrets and variables, Actions):

| Secret | Where to get it |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | Supabase dashboard, Account, Access Tokens, Generate new token |
| `SUPABASE_DB_PASSWORD` | the database password set when the project was created (Project Settings, Database, Reset database password if it is lost) |

The job runs in the GitHub environment `production`. Adding required reviewers to that environment (Settings, Environments, production) makes every run wait for approval.

## Not covered here (T48)

After the first push the database has the schema and the pg_cron jobs, but the jobs that call Edge Functions fail until the rest of the release setup is done: the Vault secrets (`project_url` and each function's secret, see the feature docs), `supabase secrets set` for the functions, `supabase functions deploy` (with `--no-verify-jwt` where `supabase/config.toml` says so), Auth providers and redirect URLs (docs/sign-in.md), and the Daily webhook (docs/video-meetings.md).
