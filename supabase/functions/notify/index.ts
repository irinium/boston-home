// Sends queued push notifications (public.notification_outbox) through the Expo push service.
// Called every minute by pg_cron (see migration 20261204100000_push_notifications.sql).
// Deploy: supabase functions deploy notify --no-verify-jwt
// Secrets: supabase secrets set NOTIFY_SECRET=<random> EXPO_ACCESS_TOKEN=<Expo access token>
// EXPO_ACCESS_TOKEN is required: "enhanced push security" must be on for the Expo project.
// EXPO_PUSH_URL (optional) points the function at a local stub instead of the Expo service.
// Vault (read by the cron job): select vault.create_secret('<same random>', 'notify_secret');
// (`project_url` is already stored for video-cleanup.)
import { createClient } from '../_shared/supabase-client.ts';

import { json } from '../_shared/daily-http.ts';
import { expoPushApi } from '../_shared/expo-push-http.ts';
import { sendDuePushes, type ClaimedPush } from '../_shared/notify.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';
import { hasBearer } from '../_shared/secret.ts';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('notify', reporter, async (req) => {
  if (!hasBearer(req.headers.get('Authorization'), Deno.env.get('NOTIFY_SECRET'))) return json({ error: 'unauthorized' }, 401);

  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (!accessToken) {
    console.error('notify misconfigured: EXPO_ACCESS_TOKEN is not set');
    return json({ error: 'misconfigured' }, 500);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const result = await sendDuePushes({
    claim: async (limit) => {
      const { data, error } = await admin.rpc('claim_push_batch', { p_limit: limit });
      if (error) throw error;
      return (data ?? []) as ClaimedPush[];
    },
    finish: async ({ sent, retry, deadTokens }) => {
      const { error } = await admin.rpc('finish_push_batch', { p_sent: sent, p_retry: retry, p_dead_tokens: deadTokens });
      if (error) throw error;
    },
    push: expoPushApi({ accessToken, url: Deno.env.get('EXPO_PUSH_URL') }),
    log: (message, detail) => console.error(message, detail),
  });
  return json(result);
}));
