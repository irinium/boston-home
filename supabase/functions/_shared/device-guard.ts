// Request guard for Edge Functions: a per-user rate limit and, when integrity is enforced,
// a recent passed device check. Pure logic over small ports, so it is covered by Jest.

/** off: no device checks; report: checks run and are recorded but never block; enforce: they block. */
export type IntegrityMode = 'off' | 'report' | 'enforce';

export function integrityMode(value: string | undefined): IntegrityMode {
  return value === 'report' || value === 'enforce' ? value : 'off';
}

export type RateLimit = { name: string; limit: number; windowSeconds: number };

/** Per-user limits. Generous for people, tight enough to make scripted abuse slow. */
export const LIMITS = {
  deviceChallenge: { name: 'device-challenge', limit: 30, windowSeconds: 3600 },
  deviceCheckIn: { name: 'device-check-in', limit: 30, windowSeconds: 3600 },
  meetingJoin: { name: 'meeting-join', limit: 30, windowSeconds: 600 },
  deleteAccount: { name: 'delete-account', limit: 5, windowSeconds: 3600 },
} satisfies Record<string, RateLimit>;

/** How long a passed device check lets an account call guarded functions. */
export const DEVICE_CHECK_MAX_AGE_SECONDS = 24 * 3600;

export type GuardPorts = {
  hitRateLimit(bucket: string, limit: number, windowSeconds: number): Promise<boolean>;
  hasRecentDeviceCheck(userId: string, maxAgeSeconds: number): Promise<boolean>;
  mode: IntegrityMode;
  log(message: string, detail?: unknown): void;
};

export type Reply = { status: number; body: Record<string, unknown> };

/**
 * Null when the request may go on, otherwise the reply to send. A broken rate-limit store
 * lets requests through (and logs), so an outage of the counter never locks everyone out.
 */
export async function guard(
  ports: GuardPorts,
  userId: string,
  options: { limit: RateLimit; requireDevice?: boolean },
): Promise<Reply | null> {
  const { limit } = options;
  const allowed = await ports.hitRateLimit(`${limit.name}:${userId}`, limit.limit, limit.windowSeconds).catch((e) => {
    ports.log('rate limit unavailable', String(e));
    return true;
  });
  if (!allowed) return { status: 429, body: { error: 'rate_limited', retry_after: limit.windowSeconds } };

  if (options.requireDevice && ports.mode === 'enforce') {
    const checked = await ports.hasRecentDeviceCheck(userId, DEVICE_CHECK_MAX_AGE_SECONDS).catch((e) => {
      ports.log('device check lookup failed', String(e));
      return false;
    });
    if (!checked) return { status: 403, body: { error: 'device_check_required' } };
  }
  return null;
}
