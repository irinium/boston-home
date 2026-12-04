# Video meetings

`supabase/functions/meeting-join` checks in the database that the caller is a participant, the room is open (from 10 minutes before the start until 12 hours after) and nobody is blocked or suspended. It then creates a private two-person Daily room on first join and returns a personal token link. Calls have no time limit: neither the room nor the token ejects anyone. Recording and screen sharing are off.

- **Ending access.** Cancelling a meeting (by either woman, by a block, or because an account is suspended, which cancels her meetings) queues its room in `video_room_closures`. `supabase/functions/video-cleanup` runs every minute and deletes the room at Daily, which ejects anyone still in the call. Join tokens expire 15 minutes after issue, so a link copied from browser history is soon useless.
- **Errors.** Known database codes answer 403/404 with the code; anything else answers 500 and is logged. Daily failures answer 502 `video_unavailable`. If both women create the room at once, the loser reads it again.
- **Code layout.** The use cases live in `supabase/functions/_shared/video.ts` behind small ports (database, Daily, clock, log) and are unit-tested in Jest; the `index.ts` files only wire Supabase and `fetch`.
- **Chat (product decision).** Daily's in-call chat is on and is not filtered by `contains_contact_info`: exchanging contacts during or after the call is the users' own responsibility. Before joining, the app shows a safety warning (as marketplaces and dating apps do): contacts at your own risk, no documents or address, never send money. Reports still work on the person.
- **Privacy policy.** Daily.co (Daily Co., Inc.) is a data processor for video and audio; nothing is recorded. It must be named in the privacy policy with its DPA.
- **Room names.** Clients cannot read `meetings.video_room_name`, but a participant sees her room's name in the join URL. That is harmless: the room is private and needs a token. `meeting_for_join` stays service-role only because it takes the user id as a parameter; granted to clients, anyone could act as any participant.
- **Who may meet.** `can_meet(a, b)`, the pair form of the [interaction guard](interaction-guard.md) (neither suspended, no block between them), guards booking, the free-time list and joining. A suspension (often for safety) also cancels her scheduled meetings, declines requests to her listing (the other women get their credit back) and withdraws the requests she sent; lifting it restores nothing; deleting a meeting (account deletion) closes its room too.

## Release checks

- Camera and microphone inside the in-app browser (`expo-web-browser`) work on a real iPhone (SFSafariViewController) and Android phone (Custom Tabs). Fallback if not: the system browser, or the Daily React Native SDK in a development build.
- The Vault secrets `project_url` and `video_cleanup_secret` exist and match `VIDEO_CLEANUP_SECRET`. A missing secret makes the cron job fail in `cron.job_run_details`; a wrong one makes the function answer 401.
- Monitoring alerts when `select public.stale_room_closures()` (service role) is above 0: rooms of cancelled or blocked meetings still open after 5 minutes.

Setup: create a Daily account (10,000 participant minutes a month are free), then:

```bash
supabase secrets set DAILY_API_KEY=... VIDEO_CLEANUP_SECRET=<random>
supabase functions deploy meeting-join
supabase functions deploy video-cleanup --no-verify-jwt
supabase functions deploy daily-webhook --no-verify-jwt
```

Register the attendance webhook at Daily (`POST https://api.daily.co/v1/webhooks` with `url` = `https://<project>.supabase.co/functions/v1/daily-webhook` and `eventTypes: ["participant.joined"]`), then `supabase secrets set DAILY_WEBHOOK_SECRET=<hmac from the answer>`. Without it no pair ever counts as met, so repeat meetings stay free and every meeting ends as missed.

and in the SQL editor store the two Vault secrets the cron job reads: `select vault.create_secret('https://<project>.supabase.co', 'project_url'); select vault.create_secret('<same random>', 'video_cleanup_secret');`
