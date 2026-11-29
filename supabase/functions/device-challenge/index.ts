// Issues a one-time challenge for the next device check-in.
// Deploy: supabase functions deploy device-challenge
import { createClient } from '../_shared/supabase-client.ts';

import { json } from '../_shared/daily-http.ts';
import { deviceDb } from '../_shared/device-db.ts';
import { guard, integrityMode, LIMITS } from '../_shared/device-guard.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('device-challenge', reporter, async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);
  const userId = userData.user.id;

  const mode = integrityMode(Deno.env.get('INTEGRITY_MODE'));
  if (mode === 'off') return json({ status: 'skipped' });

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const db = deviceDb((fn, args) => admin.rpc(fn, args));
  const log = (message: string, detail?: unknown) => console.error(message, detail);
  const blocked = await guard({ ...db, mode, log }, userId, { limit: LIMITS.deviceChallenge });
  if (blocked) return json(blocked.body, blocked.status);

  try {
    return json({ challenge: await db.issueChallenge(userId) });
  } catch (e) {
    log('issue_device_challenge failed', String(e));
    return json({ error: 'failed' }, 500);
  }
}));
