// Deletes accounts that stayed inactive through the 6-month grace period after their warning
// email (data retention). Called daily by pg_cron (see the data retention migration).
// The warning email is sent by the transactional emails (T29), not here.
// Deploy: supabase functions deploy retention-cleanup --no-verify-jwt
// Secrets: supabase secrets set RETENTION_CLEANUP_SECRET=...
import { createClient } from '../_shared/supabase-client.ts';

import { json } from '../_shared/daily-http.ts';
import { deleteInactiveAccounts } from '../_shared/retention.ts';
import { hasBearer } from '../_shared/secret.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

// Same buckets and folder layout as delete-account.
const BUCKETS = ['listing-photos', 'profile-photos'];

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('retention-cleanup', reporter, async (req) => {
  if (!hasBearer(req.headers.get('Authorization'), Deno.env.get('RETENTION_CLEANUP_SECRET'))) {
    return json({ error: 'unauthorized' }, 401);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const log = (message: string, detail?: unknown) => console.error(message, detail);

  const deletions = await deleteInactiveAccounts({
    dueAccounts: async (limit) => {
      const { data, error } = await admin.rpc('inactive_accounts_due', { p_limit: limit });
      if (error) throw error;
      return (data ?? []) as string[];
    },
    isStillDue: async (userId) => {
      const { data, error } = await admin.rpc('is_due_for_deletion', { p_user: userId });
      if (error) throw error;
      return data === true;
    },
    deleteAccount: async (userId) => {
      for (const bucket of BUCKETS) {
        const { data: files, error } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
        if (error) throw error;
        const paths = (files ?? []).map((f) => `${userId}/${f.name}`);
        if (paths.length > 0) {
          const { error: removeError } = await admin.storage.from(bucket).remove(paths);
          if (removeError) throw removeError;
        }
      }
      // Cascades to profile, listing, requests, slots, meetings, credits and the warning.
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
    log,
  });
  return json(deletions);
}));
