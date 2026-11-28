# Landing page and waitlist

`landing/` is a standalone static site (UA and EN) with a waitlist for the launch: `index.html` (sign-up) and
`manage.html` (confirm or remove an address). It has no build step, no third-party scripts, fonts or analytics,
and no cookies; a Content-Security-Policy allows only its own files and the Supabase API. The only thing kept
in the browser is the visitor's language choice.

**Double opt-in.**
1. The form posts to the `waitlist` Edge Function. It records the attempt with `waitlist_request` and, when that
   says so, mails a confirmation link after answering. The page gets the same answer for a new, a listed or a
   confirmed address, so it cannot be used to check who signed up.
2. The link (`manage.html#token=…`, the secret stays in the fragment) confirms the address with
   `confirm_waitlist`. Only confirmed addresses may get the launch email; unconfirmed ones are deleted after
   48 hours (`prune_waitlist`, pg_cron hourly). Only a hash of the secret is stored.
3. The same page removes the address (`leave_waitlist`); the launch email must link to it too.

**Limits** count attempts, never stored rows: 5 sign-ups per visitor per hour (a keyed hash of the IP, never the
IP itself) and at most one confirmation mail per address per day, so the form cannot flood someone's inbox.
The team counts confirmed people with `select * from waitlist_size()` (service role).

**Before publishing:**
1. Fill in `landing/config.js`: the project URL, the **anon** key, and for the notice next to the form the
   controller, a contact address and (when ready) the privacy policy URL. The controller is the sole
   proprietor (ФОП, full name) during closed testing and the LLC (ТОВ, full name) from the public release;
   change `controller` and redeploy the page before that release.
2. Deploy the function and set its secrets:
   `supabase functions deploy waitlist` and
   `supabase secrets set WAITLIST_SECRET=<random> RESEND_API_KEY=... WAITLIST_FROM='Boston Home <hello@your-domain>' WAITLIST_PAGE_URL=https://<landing> WAITLIST_ORIGIN=https://<landing>`.
   Mail goes through the shared Resend adapter (`_shared/resend-http.ts`), the same one transactional emails use; another provider means replacing that one adapter.
3. Check on the deployed function that forged IP headers do not get around the per-visitor limit. The visitor
   is taken from `cf-connecting-ip`, else the last `X-Forwarded-For` entry (the one the gateway adds); anything a
   caller puts in front must be ignored. From one machine, send three sign-ups with different forged headers:

   ```bash
   URL=https://<project>.supabase.co/functions/v1/waitlist
   for i in 1 2 3; do
     curl -s -o /dev/null -w '%{http_code}\n' -X POST "$URL" \
       -H "Origin: https://<landing>" -H 'Content-Type: application/json' \
       -H "X-Forwarded-For: 198.51.100.$i" -H "cf-connecting-ip: 203.0.113.$i" \
       -d "{\"email\":\"limit-check-$i@your-domain\",\"locale\":\"en\"}"
   done
   ```

   Each call answers `202`. Then, in the SQL editor:
   `select bucket, attempts from waitlist_attempts where window_start > now() - interval '1 hour' order by attempts desc;`
   The three calls must show as **one** bucket with `attempts = 3`. Three buckets with one attempt each mean the
   gateway passes the forged headers through: stop and fix `clientIp` before publishing. Clean up with
   `delete from waitlist where email like 'limit-check-%';`.
4. Upload the `landing/` folder (without the `*.test.js` files) to any static host, for example Cloudflare
   Pages, Netlify or GitHub Pages. Try it locally with `cd landing && python3 -m http.server`.
