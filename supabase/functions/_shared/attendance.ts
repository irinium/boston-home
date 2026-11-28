// Records who joined a meeting's call, from Daily's participant.joined webhook. A pair counts as
// "met" in the database only when both women joined (migration 20261231000000_meeting_attendance).
import { safeEqual } from './secret.ts';

/** Events older or newer than this are refused, so a captured request cannot be replayed later. */
export const MAX_SKEW_MS = 5 * 60_000;

export type AttendancePorts = {
  /** `record_meeting_join` with the service role; false when the room or user is unknown. */
  recordJoin(roomName: string, userId: string, joinedAt: Date): Promise<{ error: { message: string } | null }>;
  /** The webhook secret as Daily shows it (base64). */
  secret: string | undefined;
  now(): Date;
  log(message: string, detail?: unknown): void;
};

export type WebhookReply = { status: number; body: Record<string, unknown> };

const toBase64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Daily signs `timestamp.body` with HMAC-SHA256 under the base64-decoded secret, base64-encoded. */
export async function dailySignature(secret: string, timestamp: string, body: string): Promise<string | null> {
  const keyBytes = fromBase64(secret);
  if (!keyBytes) return null;
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`));
  return toBase64(mac);
}

/** Timestamp header in seconds or milliseconds since the epoch. */
function timestampMs(value: string): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n;
}

async function verified(ports: AttendancePorts, signature: string | null, timestamp: string | null, body: string) {
  if (!ports.secret || !signature || !timestamp) return false;
  const at = timestampMs(timestamp);
  if (at === null || Math.abs(ports.now().getTime() - at) > MAX_SKEW_MS) return false;
  const expected = await dailySignature(ports.secret, timestamp, body);
  return expected !== null && safeEqual(expected, signature);
}

/** Handles one webhook call from Daily. Only participant.joined changes anything. */
export async function handleDailyWebhook(
  ports: AttendancePorts,
  headers: { signature: string | null; timestamp: string | null },
  body: string,
): Promise<WebhookReply> {
  let event: any;
  try {
    event = JSON.parse(body);
  } catch {
    return { status: 400, body: { error: 'bad_request' } };
  }
  // Daily checks a new webhook URL with an unsigned test call; answering it changes nothing.
  if (event && typeof event === 'object' && event.test !== undefined && event.type === undefined) {
    return { status: 200, body: { ok: true } };
  }
  if (!(await verified(ports, headers.signature, headers.timestamp, body))) {
    return { status: 401, body: { error: 'unauthorized' } };
  }
  if (event?.type !== 'participant.joined') return { status: 200, body: { ignored: true } };

  const room = event.payload?.room;
  const userId = event.payload?.user_id;
  if (typeof room !== 'string' || typeof userId !== 'string') return { status: 200, body: { ignored: true } };
  const joinedSec = Number(event.payload?.joined_at);
  const joinedAt = Number.isFinite(joinedSec) && joinedSec > 0 ? new Date(joinedSec * 1000) : ports.now();

  const { error } = await ports.recordJoin(room, userId, joinedAt);
  if (error) {
    // A non-2xx answer makes Daily retry the event.
    ports.log('record_meeting_join failed', error.message);
    return { status: 500, body: { error: 'failed' } };
  }
  return { status: 200, body: { ok: true } };
}
