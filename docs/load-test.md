# Load test

A manual GitHub Actions workflow (`.github/workflows/load-test.yml`, T75) measures how the backend holds up under many simultaneous users. It runs against a throwaway **local** Supabase stack started inside the runner, never against the cloud test or production projects, so it uses none of their quotas.

Run it: GitHub → Actions → **Load test** → Run workflow, with:

- `members`: seeded members, each with an active listing (default 2000);
- `vus`: peak simultaneous users (default 200; 30% guests, 70% members);
- `duration`: steady phase at the peak (default `3m`).

What it does:

1. `supabase start` without the services the test does not use (storage, realtime, studio and others).
2. `load/seed.sql` creates the members and listings over twelve European cities.
3. k6 (`load/k6.js`): guests search the showcase; members load their account, search, open a listing and sometimes send a request. Members sign their own tokens with the local JWT secret, so no sign-in mail is involved.
4. The job summary shows k6's results and the 15 slowest database queries (`pg_stat_statements`); the full report is a downloadable artifact.

Pass marks: under 1% server errors or timeouts, and the 95th percentile under 800 ms for search and listing detail and under 500 ms for the account. Refusals such as the daily request limit, the listing-detail budget or a duplicate request are counted as `business_refusals`, not as failures.

Limits: a GitHub runner is a small machine (4 CPUs, 16 GB), not the Supabase cloud plan, so the numbers show where the code slows down (slow queries, missing indexes), not the exact capacity of a paid plan. Photos, the map and Edge Functions are not part of this test.
