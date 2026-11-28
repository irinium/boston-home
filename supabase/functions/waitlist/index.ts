// Waitlist sign-up for the landing page: records the attempt and mails a confirmation link.
// Called by the page with the anon key. Logic: ../_shared/waitlist.ts.
// Deploy: supabase functions deploy waitlist
// Secrets: supabase secrets set WAITLIST_SECRET=<random> RESEND_API_KEY=... \
//   WAITLIST_FROM='Boston Home <hello@your-domain>' WAITLIST_PAGE_URL=https://your-landing \
//   WAITLIST_ORIGIN=https://your-landing
import { createClient } from 'npm:@supabase/supabase-js@2';

import { resendSender } from '../_shared/resend-http.ts';
import { handleWaitlist, type WaitlistPorts } from '../_shared/waitlist.ts';
import { byteaHex, clientKeyer, newToken, sha256 } from '../_shared/waitlist-crypto.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));

const ports: WaitlistPorts = {
  request: async (email, locale, client, tokenHash) => {
    const { data, error } = await admin.rpc('waitlist_request', {
      p_email: email,
      p_locale: locale,
      p_client: client,
      p_token_hash: byteaHex(tokenHash),
    });
    if (error) throw error;
    return data === true;
  },
  mailFailed: async (tokenHash) => {
    const { error } = await admin.rpc('waitlist_mail_failed', { p_token_hash: byteaHex(tokenHash) });
    if (error) throw error;
  },
  mail: resendSender({ apiKey: env('RESEND_API_KEY'), from: env('WAITLIST_FROM') }),
  newToken: () => newToken(),
  sha256: (text) => sha256(text),
  clientKey: clientKeyer(env('WAITLIST_SECRET')),
  // @ts-ignore EdgeRuntime is provided by Supabase Edge Functions.
  later: (work) => EdgeRuntime.waitUntil(work),
  log: (message, detail) => console.error(message, detail),
};

const config = { pageUrl: env('WAITLIST_PAGE_URL'), allowedOrigin: env('WAITLIST_ORIGIN') || '*' };

Deno.serve((req) => handleWaitlist(req, ports, config));
