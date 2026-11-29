// One-click unsubscribe from optional emails (the link in their footer and List-Unsubscribe).
// Logic: ../_shared/unsubscribe.ts.
// Deploy: supabase functions deploy email-unsubscribe --no-verify-jwt
import { createClient } from '../_shared/supabase-client.ts';

import { handleUnsubscribe } from '../_shared/unsubscribe.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(
  withErrorReporting('email-unsubscribe', reporter, (req) =>
    handleUnsubscribe(req, async (token) => {
      const { error } = await admin.rpc('unsubscribe_emails', { p_token: token });
      if (error) throw error;
    }),
  ),
);
