// CORS for Edge Functions that the web app calls. `supabase.functions.invoke` sends
// `Authorization` and `apikey` headers, so browsers send an OPTIONS preflight first.
// Pure helpers (no Deno APIs), so the rules are covered by Jest.

export const CORS_ALLOW_HEADERS = 'authorization, x-client-info, apikey, content-type';

/**
 * Headers for a response to `requestOrigin`. `allowedOrigins` is a comma-separated list
 * (the `ALLOWED_ORIGINS` secret, e.g. the app's web origin). Unset means any origin: the
 * functions authenticate with a bearer token, never with cookies, so `*` exposes nothing extra.
 * A request from an origin that is not listed gets no `Access-Control-Allow-Origin`.
 */
export function corsHeaders(
  allowedOrigins: string | undefined,
  requestOrigin: string | null,
  methods = 'POST, OPTIONS',
): Record<string, string> {
  const base = { 'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS, 'Access-Control-Allow-Methods': methods };
  const list = (allowedOrigins ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (list.length === 0) return { ...base, 'Access-Control-Allow-Origin': '*' };
  const allowed = requestOrigin !== null && list.includes(requestOrigin);
  return { ...base, ...(allowed ? { 'Access-Control-Allow-Origin': requestOrigin } : {}), Vary: 'Origin' };
}

/** The answer to a preflight request, or null when the request is not one. */
export function preflight(
  method: string,
  allowedOrigins: string | undefined,
  requestOrigin: string | null,
): { status: 204; headers: Record<string, string> } | null {
  return method === 'OPTIONS' ? { status: 204, headers: corsHeaders(allowedOrigins, requestOrigin) } : null;
}
