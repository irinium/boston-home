# Data export and legal pages

`supabase/functions/export-my-data` returns everything stored about the caller as one JSON file (GDPR art. 15 and 20, Swiss FADP). The database function `export_user_data` (service role only) decides what belongs to her: profile, listing, free time, requests, meetings, reports she filed, the number of accounts she blocked, credits and verification checks. It leaves out anything that identifies another woman (ids, names and messages of the other side, report snapshots, video room names) and moderation internals (only a neutral `account_restricted` flag, never the suspension reason). Every section is an explicit column allowlist, and the SQL tests pin the exported keys, so a new column is exported only on purpose. Photos come as signed links that expire after one hour. The use case is in `supabase/functions/_shared/export.ts` behind ports, like the video functions. In the app, My profile has an "Export my data" button. On iOS and Android it writes the `.json` file to its own cache folder (`data-export`) and offers it through the share sheet (`expo-sharing`). The file stays until the next export, app start or sign-out, because on Android the target app reads it after the sheet closes; on web it downloads. The function answers CORS preflights through `_shared/cors.ts`; set `ALLOWED_ORIGINS` to the web app's origin to restrict it (unset allows any origin, which is safe because auth is a bearer token, not a cookie).

The Privacy Policy and Terms of Use (`/legal/privacy`, `/legal/terms`, UA and EN) are plain data in `src/features/legal/content`. They are **drafts**: the controller is the sole proprietor (FOP) Iryna Vasylivna Shvets with the `privacy@boston-home.com` and `support@boston-home.com` mailboxes, and a PO box as the postal address (never a home address); if the operator changes (for example to an LLC, TOV), update the policy and tell members in the app; keep the section 5 sentence on DPAs only once the DPAs are signed (T49), approve the text, then set `draft: false` to remove the draft notice.

```bash
supabase secrets set ALLOWED_ORIGINS=https://<web app origin>   # optional
supabase functions deploy export-my-data
```

