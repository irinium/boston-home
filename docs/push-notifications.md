# Push notifications

Pushes never show a name, city, message or time: only a generic line such as "You have a new request". Triggers on requests and meetings add rows to `notification_outbox` (never HTTP); `supabase/functions/notify`, run every minute by pg_cron, sends them through Expo and checks again at send time that the event still matters (no block, nobody suspended, still pending or scheduled, push not switched off). Device tokens are bound to the Supabase Auth session that registered them, so any sign-out stops pushes to that phone.

Setup:

1. The app is linked to the EAS project `@irinium/boston-home` (`owner` and `extra.eas.projectId` in `app.json`); add APNs and FCM v1 credentials in EAS.
2. Turn on **enhanced push security** for the Expo project and create an access token. It is required: without it anyone holding a device token could send any text as Boston Home.
3. Deploy:

```bash
supabase secrets set NOTIFY_SECRET=<random> EXPO_ACCESS_TOKEN=<expo access token>
supabase functions deploy notify --no-verify-jwt
```

and in the SQL editor: `select vault.create_secret('<same random>', 'notify_secret');` (`project_url` is shared with video-cleanup). For local runs, `EXPO_PUSH_URL` points the function at a stub.
