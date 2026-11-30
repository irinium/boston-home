// Health checks (T47): reads public.health_report() and sends an alert to Sentry for every
// problem, plus a cron check-in so a run that never happens alerts too. Logic: ../_shared/health.ts.
// Called every five minutes by pg_cron (migration 20270125000000_monitoring.sql).
// Deploy: supabase functions deploy health-check --no-verify-jwt
// Secrets: supabase secrets set HEALTH_CHECK_SECRET=<random> SENTRY_DSN=<EU project DSN>
// Vault (read by the cron job): select vault.create_secret('<same random>', 'health_check_secret');
import { createClient } from '../_shared/supabase-client.ts';

import { json } from '../_shared/daily-http.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';
import { type HealthReport, runHealthCheck } from '../_shared/health.ts';
import { hasBearer } from '../_shared/secret.ts';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('health-check', reporter, async (req) => {
  if (!hasBearer(req.headers.get('Authorization'), Deno.env.get('HEALTH_CHECK_SECRET'))) return json({ error: 'unauthorized' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const result = await runHealthCheck({
    report: async () => {
      const { data, error } = await admin.rpc('health_report');
      if (error) throw error;
      return data as HealthReport;
    },
    reporter,
  });
  return json(result, result.ok ? 200 : 503);
}));
