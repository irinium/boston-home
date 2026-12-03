// Gives a participant a link into the private video room of her meeting.
// Deploy: supabase functions deploy meeting-join
// Secrets: supabase secrets set DAILY_API_KEY=...
import { createClient } from '../_shared/supabase-client.ts';

import { dailyApi, json } from '../_shared/daily-http.ts';
import { deviceDb } from '../_shared/device-db.ts';
import { guard, integrityMode, LIMITS } from '../_shared/device-guard.ts';
import { joinMeeting } from '../_shared/video.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('meeting-join', reporter, async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const blocked = await guard(
    { ...deviceDb((fn, args) => admin.rpc(fn, args)), mode: integrityMode(Deno.env.get('INTEGRITY_MODE')), log: console.error },
    userData.user.id,
    { limit: LIMITS.meetingJoin, requireDevice: true },
  );
  if (blocked) return json(blocked.body, blocked.status);

  const { meeting_id: meetingId } = await req.json().catch(() => ({}));

  const reply = await joinMeeting(
    {
      meetingForJoin: async (id, user) => {
        const { data, error } = await admin.rpc('meeting_for_join', { p_meeting_id: id, p_user: user });
        return { data: Array.isArray(data) ? data[0] ?? null : data, error };
      },
      joinErrors: async () => {
        const { data, error } = await admin.rpc('meeting_rules');
        if (error) throw new Error(error.message);
        return (data as { join_errors?: string[] } | null)?.join_errors ?? [];
      },
      daily: dailyApi(Deno.env.get('DAILY_API_KEY')!, Deno.env.get('DAILY_API_URL')),
      now: () => new Date(),
      log: (message, detail) => console.error(message, detail),
    },
    userData.user.id,
    meetingId,
  );
  return json(reply.body, reply.status);
}));
