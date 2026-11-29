// One-click unsubscribe from optional emails (the link in their footer and List-Unsubscribe).
// Logic: ../_shared/unsubscribe.ts.
// Deploy: supabase functions deploy email-unsubscribe --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';

import { handleUnsubscribe } from '../_shared/unsubscribe.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve((req) =>
  handleUnsubscribe(req, async (token) => {
    const { error } = await admin.rpc('unsubscribe_emails', { p_token: token });
    if (error) throw error;
  }),
);
