// Verifies a credit pack purchase with its store and grants the credits, exactly once.
// Body: { store: 'app_store' | 'play', product_id, token }, where token is the App Store
// transactionId or the Play purchaseToken.
// Deploy: supabase functions deploy purchase-verify
// Secrets: supabase secrets set APPLE_ISSUER_ID=... APPLE_KEY_ID=... APPLE_PRIVATE_KEY="$(cat AuthKey.p8)" \
//   APPLE_BUNDLE_ID=app.bostonhome PLAY_PACKAGE_NAME=app.bostonhome PLAY_SERVICE_ACCOUNT="$(cat sa.json)"
// Policy: ALLOWED_PURCHASE_ENVIRONMENTS=production (default) or "production,sandbox" on a test
//   project; SANDBOX_TESTER_IDS=<user ids, comma-separated> that may also buy in the sandbox.
// Local stubs (optional): APP_STORE_API_URLS, GOOGLE_OAUTH_TOKEN_URL, PLAY_API_URL.
import { createClient } from '../_shared/supabase-client.ts';

import { environmentPolicy, verifyPurchase } from '../_shared/billing.ts';
import { APP_STORE_HOSTS, appStoreGateway, databaseLedger, playGateway, urlsFrom } from '../_shared/billing-http.ts';
import { json } from '../_shared/daily-http.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

// Created once per instance, so the store access tokens are cached between requests.
const stores = {
  app_store: appStoreGateway({
    issuerId: env('APPLE_ISSUER_ID'),
    keyId: env('APPLE_KEY_ID'),
    privateKeyPem: env('APPLE_PRIVATE_KEY'),
    bundleId: env('APPLE_BUNDLE_ID'),
    hosts: urlsFrom(env('APP_STORE_API_URLS'), APP_STORE_HOSTS),
  }),
  play: playGateway({
    serviceAccount: JSON.parse(env('PLAY_SERVICE_ACCOUNT') || '{}'),
    packageName: env('PLAY_PACKAGE_NAME'),
    tokenUrl: env('GOOGLE_OAUTH_TOKEN_URL') || undefined,
    publisherUrl: env('PLAY_API_URL') || undefined,
  }),
};
const acceptsEnvironment = environmentPolicy(env('ALLOWED_PURCHASE_ENVIRONMENTS') || 'production', env('SANDBOX_TESTER_IDS'));

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('purchase-verify', reporter, async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const url = env('SUPABASE_URL');
  const userClient = createClient(url, env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'));

  const reply = await verifyPurchase(
    {
      stores,
      ledger: databaseLedger((fn, args) => admin.rpc(fn, args)),
      acceptsEnvironment,
      log: (message, detail) => console.error(message, detail),
    },
    userData.user.id,
    body,
  );
  return json(reply.body, reply.status);
}));
