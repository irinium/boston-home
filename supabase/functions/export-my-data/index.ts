// Returns everything stored about the caller as a JSON file (GDPR art. 15 and 20, Swiss FADP art. 25 and 28).
// Deploy: supabase functions deploy export-my-data
// Optional secret: ALLOWED_ORIGINS=https://<web app origin> (comma-separated; unset allows any origin).
import { createClient } from '../_shared/supabase-client.ts';

import { corsHeaders, preflight } from '../_shared/cors.ts';
import { exportMyData } from '../_shared/export.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('export-my-data', reporter, async (req) => {
  const allowedOrigins = Deno.env.get('ALLOWED_ORIGINS');
  const origin = req.headers.get('Origin');
  const cors = corsHeaders(allowedOrigins, origin);
  const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body, null, 2), {
      status,
      // Personal data: never cache it anywhere on the way.
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
    });

  const pre = preflight(req.method, allowedOrigins, origin);
  if (pre) return new Response(null, pre);
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { id, email, created_at } = userData.user;

  const reply = await exportMyData(
    {
      exportUserData: async (userId) => {
        const { data, error } = await admin.rpc('export_user_data', { p_user: userId });
        return { data, error };
      },
      signPhotos: async (bucket, paths, seconds) => {
        const { data, error } = await admin.storage.from(bucket).createSignedUrls(paths, seconds);
        if (error) throw error;
        return paths.map((path) => data.find((d) => d.path === path)?.signedUrl ?? null);
      },
      now: () => new Date(),
      log: (message, detail) => console.error(message, detail),
    },
    { id, email, created_at },
  );

  if (reply.status !== 200) return json(reply.body, reply.status);
  return json(reply.body, 200, {
    'Content-Disposition': `attachment; filename="${reply.fileName}"`,
    // Lets the browser read the file name from a cross-origin response.
    'Access-Control-Expose-Headers': 'Content-Disposition',
  });
}));
