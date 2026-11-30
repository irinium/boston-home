// Deletes the caller's photos and account (App Store guideline 5.1.1(v), GDPR art. 17).
// Deploy: supabase functions deploy delete-account
import { createClient } from '../_shared/supabase-client.ts';

import { deviceDb } from '../_shared/device-db.ts';
import { guard, integrityMode, LIMITS } from '../_shared/device-guard.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const BUCKETS = ['listing-photos', 'profile-photos'];

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('delete-account', reporter, async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const authHeader = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return new Response('Unauthorized', { status: 401 });
  const userId = userData.user.id;

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // Rate limit only: deleting an account must work even from a device that fails the integrity check.
  const blocked = await guard(
    { ...deviceDb((fn, args) => admin.rpc(fn, args)), mode: integrityMode(Deno.env.get('INTEGRITY_MODE')), log: console.error },
    userId,
    { limit: LIMITS.deleteAccount },
  );
  if (blocked) return new Response(JSON.stringify(blocked.body), { status: blocked.status, headers: { 'Content-Type': 'application/json' } });
  for (const bucket of BUCKETS) {
    const { data: files } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
    const paths = (files ?? []).map((f) => `${userId}/${f.name}`);
    if (paths.length > 0) await admin.storage.from(bucket).remove(paths);
  }

  // Cascades to profile, listing, requests, slots, meetings and credits.
  // Reports about this user keep their snapshot for moderation (reported_id becomes null).
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return new Response('Delete failed', { status: 500 });
  return new Response(null, { status: 204 });
}));
