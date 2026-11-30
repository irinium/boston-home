// Emails the moderators about serious reports from public.moderator_alerts. Called every minute by
// pg_cron when something is due. Logic: ../_shared/moderator-alerts.ts.
// Deploy: supabase functions deploy moderator-alerts --no-verify-jwt
// Secrets: supabase secrets set MODERATOR_ALERTS_SECRET=... RESEND_API_KEY=... \
//   EMAIL_FROM='Account <account@your-domain>' ADMIN_PANEL_URL=https://admin.your-domain
import { createClient } from '../_shared/supabase-client.ts';

import { json } from '../_shared/daily-http.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';
import { sendModeratorAlerts, type ModeratorAlert } from '../_shared/moderator-alerts.ts';
import { resendSender } from '../_shared/resend-http.ts';
import { hasBearer } from '../_shared/secret.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('moderator-alerts', reporter, async (req) => {
  if (!hasBearer(req.headers.get('Authorization'), env('MODERATOR_ALERTS_SECRET'))) {
    return json({ error: 'unauthorized' }, 401);
  }
  if (!env('RESEND_API_KEY') || !env('EMAIL_FROM')) {
    console.error('moderator-alerts: RESEND_API_KEY or EMAIL_FROM is not set');
    return json({ error: 'misconfigured' }, 500);
  }

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const result = await sendModeratorAlerts({
    claim: async (limit) => {
      const { data, error } = await admin.rpc('claim_moderator_alerts', { p_limit: limit });
      if (error) throw error;
      return (data ?? []) as ModeratorAlert[];
    },
    finish: async (sent, retry) => {
      const { error } = await admin.rpc('finish_moderator_alerts', { p_sent: sent, p_retry: retry });
      if (error) throw error;
    },
    send: resendSender({ apiKey: env('RESEND_API_KEY'), from: env('EMAIL_FROM'), url: env('RESEND_API_URL') }),
    panelUrl: env('ADMIN_PANEL_URL'),
    log: (message, detail) => console.error(message, detail),
  });
  return json(result);
}));
