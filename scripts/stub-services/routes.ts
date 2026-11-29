// Fake answers of the third-party APIs the Edge Functions call, for the local stack (T13,
// docs/local-stack.md). Pure: the server in ./server.ts records every request and asks this for
// the answer. Only the fields the functions read are filled in.

export type StubRequest = { method: string; path: string; body: unknown };
export type StubAnswer = { status: number; body: unknown };

/** The prefix each service is mounted under; the functions' *_URL env vars point here. */
export const SERVICES = {
  daily: '/daily',
  expoPush: '/expo/push/send',
  resend: '/resend/emails',
} as const;

const notFound: StubAnswer = { status: 404, body: { error: 'not_found' } };

function record(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

function daily(method: string, path: string, body: unknown, origin: string): StubAnswer {
  const room = /^\/rooms\/([^/]+)$/.exec(path);
  if (method === 'POST' && path === '/rooms') {
    const name = String(record(body).name ?? 'room');
    return { status: 200, body: { name, url: `${origin}/daily-room/${encodeURIComponent(name)}` } };
  }
  // Every room "exists", so meeting-join gets its URL without creating it first.
  if (method === 'GET' && room) return { status: 200, body: { name: decodeURIComponent(room[1]), url: `${origin}/daily-room/${room[1]}` } };
  if (method === 'DELETE' && room) return { status: 200, body: { deleted: true } };
  if (method === 'POST' && path === '/meeting-tokens') return { status: 200, body: { token: 'stub-meeting-token' } };
  return notFound;
}

export function answer({ method, path, body }: StubRequest, origin: string): StubAnswer {
  if (path.startsWith(`${SERVICES.daily}/`)) return daily(method, path.slice(SERVICES.daily.length), body, origin);
  if (method === 'POST' && path === SERVICES.expoPush) {
    const messages = Array.isArray(body) ? body : [body];
    return { status: 200, body: { data: messages.map((_, i) => ({ status: 'ok', id: `stub-ticket-${i + 1}` })) } };
  }
  if (method === 'POST' && path === SERVICES.resend) return { status: 200, body: { id: 'stub-email' } };
  return notFound;
}
