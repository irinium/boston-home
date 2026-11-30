// Verifies that the app runs unmodified on a real device (App Attest / Play Integrity) and
// applies device bans (Apple DeviceCheck / Play device recall).
// Deploy: supabase functions deploy device-check-in
// Secrets: see README, "Device integrity".
import { createClient } from '../_shared/supabase-client.ts';

import { verifyAssertion, verifyAttestation } from '../_shared/app-attest.ts';
import { json } from '../_shared/daily-http.ts';
import { checkIn, DEVICE_BAN_MAX_AGE_MONTHS } from '../_shared/device-check-in.ts';
import { deviceDb } from '../_shared/device-db.ts';
import { guard, integrityMode, LIMITS } from '../_shared/device-guard.ts';
import { deviceCheckApi, deviceUrlsFrom, googleAccessToken, playIntegrityApi } from '../_shared/device-http.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const env = (name: string) => Deno.env.get(name);
const urls = deviceUrlsFrom(env);

const deviceCheck = env('DEVICECHECK_KEY_ID') && env('DEVICECHECK_PRIVATE_KEY') && env('APPLE_TEAM_ID')
  ? deviceCheckApi(
      { teamId: env('APPLE_TEAM_ID')!, keyId: env('DEVICECHECK_KEY_ID')!, privateKeyPem: env('DEVICECHECK_PRIVATE_KEY')!, baseUrl: urls.deviceCheck },
      fetch,
    )
  : null;

const serviceAccount = env('PLAY_INTEGRITY_SERVICE_ACCOUNT');
const play = serviceAccount
  ? playIntegrityApi(
      { packageName: env('ANDROID_PACKAGE_NAME')!, baseUrl: urls.playIntegrity, accessToken: googleAccessToken(JSON.parse(serviceAccount), urls.googleToken, fetch) },
      fetch,
    )
  : null;

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('device-check-in', reporter, async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const url = env('SUPABASE_URL')!;
  const userClient = createClient(url, env('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);
  const userId = userData.user.id;

  const mode = integrityMode(env('INTEGRITY_MODE'));
  const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY')!);
  const db = deviceDb((fn, args) => admin.rpc(fn, args));
  const log = (message: string, detail?: unknown) => console.error(message, detail);
  const blocked = await guard({ ...db, mode, log }, userId, { limit: LIMITS.deviceCheckIn });
  if (blocked) return json(blocked.body, blocked.status);

  const body = await req.json().catch(() => ({}));
  try {
    const reply = await checkIn(
      {
        ...db,
        mode,
        config: {
          appId: `${env('APPLE_TEAM_ID') ?? ''}.${env('IOS_BUNDLE_ID') ?? ''}`,
          packageName: env('ANDROID_PACKAGE_NAME') ?? '',
          allowDevelopment: env('APP_ATTEST_ALLOW_DEVELOPMENT') === 'true',
          banMaxAgeMonths: Number(env('DEVICE_BAN_MAX_AGE_MONTHS')) || DEVICE_BAN_MAX_AGE_MONTHS,
        },
        now: () => new Date(),
        log,
        appAttest: { verifyAttestation, verifyAssertion },
        deviceCheck,
        play,
      },
      userId,
      body,
    );
    return json(reply.body, reply.status);
  } catch (e) {
    log('device check-in failed', String(e));
    return json({ error: 'failed' }, 500);
  }
}));
