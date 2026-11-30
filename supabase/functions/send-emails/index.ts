// Sends due transactional emails from public.email_outbox. Called every minute by pg_cron.
// Logic: ../_shared/emails.ts.
// Deploy: supabase functions deploy send-emails --no-verify-jwt
// Secrets: supabase secrets set SEND_EMAILS_SECRET=... RESEND_API_KEY=... \
//   EMAIL_FROM='Account <account@your-domain>' [EMAIL_REPLY_TO=support@your-domain]
import { createClient } from '../_shared/supabase-client.ts';

import { json } from '../_shared/daily-http.ts';
import { sendDueEmails, type QueuedEmail } from '../_shared/emails.ts';
import { resendSender } from '../_shared/resend-http.ts';
import { hasBearer } from '../_shared/secret.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('send-emails', reporter, async (req) => {
  if (!hasBearer(req.headers.get('Authorization'), env('SEND_EMAILS_SECRET'))) {
    return json({ error: 'unauthorized' }, 401);
  }
  if (!env('RESEND_API_KEY') || !env('EMAIL_FROM')) {
    console.error('send-emails: RESEND_API_KEY or EMAIL_FROM is not set');
    return json({ error: 'misconfigured' }, 500);
  }

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const result = await sendDueEmails({
    claim: async (limit) => {
      const { data, error } = await admin.rpc('claim_email_batch', { p_limit: limit });
      if (error) throw error;
      return (data ?? []) as QueuedEmail[];
    },
    finish: async (sent, retry) => {
      const { error } = await admin.rpc('finish_email_batch', { p_sent: sent, p_retry: retry });
      if (error) throw error;
    },
    send: resendSender({ apiKey: env('RESEND_API_KEY'), from: env('EMAIL_FROM'), replyTo: env('EMAIL_REPLY_TO') || undefined, url: env('RESEND_API_URL') }),
    unsubscribeUrl: (token) => `${env('SUPABASE_URL')}/functions/v1/email-unsubscribe?t=${token}`,
    log: (message, detail) => console.error(message, detail),
  });
  return json(result);
}));
