// Receives Daily webhooks and records who joined a meeting's call (participant.joined).
// Deploy: supabase functions deploy daily-webhook --no-verify-jwt
// Secrets: supabase secrets set DAILY_WEBHOOK_SECRET=<the hmac secret Daily returns for the webhook>
// Register: POST https://api.daily.co/v1/webhooks {"url": "<project>/functions/v1/daily-webhook",
//           "eventTypes": ["participant.joined"]}
import { createClient } from '../_shared/supabase-client.ts';

import { handleDailyWebhook } from '../_shared/attendance.ts';
import { json } from '../_shared/daily-http.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('daily-webhook', reporter, async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const reply = await handleDailyWebhook(
    {
      recordJoin: async (room, user, joinedAt) => {
        const { error } = await admin.rpc('record_meeting_join', {
          p_room_name: room,
          p_user: user,
          p_joined_at: joinedAt.toISOString(),
        });
        return { error };
      },
      secret: Deno.env.get('DAILY_WEBHOOK_SECRET'),
      now: () => new Date(),
      log: (message, detail) => console.error(message, detail),
    },
    { signature: req.headers.get('X-Webhook-Signature'), timestamp: req.headers.get('X-Webhook-Timestamp') },
    await req.text(),
  );
  return json(reply.body, reply.status);
}));
