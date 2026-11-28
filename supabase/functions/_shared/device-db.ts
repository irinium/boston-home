// Database adapters for device integrity: each port is one service-role RPC from the
// device integrity migration. Takes a bare `rpc` function, so it does not depend on the
// Supabase client and is covered by Jest.
import type { CheckInPorts } from './device-check-in.ts';
import type { GuardPorts } from './device-guard.ts';

export type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

const call = async (rpc: Rpc, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
};
const first = (data: unknown) => (Array.isArray(data) ? data[0] ?? null : data ?? null) as Record<string, unknown> | null;

/** PostgREST returns bytea as "\x<hex>"; it accepts the same form. */
export const hexToBytes = (hex: string) => {
  const h = hex.startsWith('\\x') ? hex.slice(2) : hex;
  if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Error('bad bytea');
  return Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
};
export const bytesToHex = (bytes: Uint8Array) => '\\x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

type DbPorts = Pick<
  CheckInPorts,
  'consumeChallenge' | 'registerKey' | 'deviceKey' | 'advanceKey' | 'recordCheck' | 'banState' | 'suspendForBan'
> &
  Pick<GuardPorts, 'hitRateLimit' | 'hasRecentDeviceCheck'> & { issueChallenge(userId: string): Promise<string> };

export function deviceDb(rpc: Rpc): DbPorts {
  return {
    issueChallenge: async (user) => String(await call(rpc, 'issue_device_challenge', { p_user: user })),
    consumeChallenge: async (user, challenge) =>
      (await call(rpc, 'consume_device_challenge', { p_user: user, p_challenge: challenge })) === true,
    registerKey: async (user, key) =>
      (await call(rpc, 'register_device_key', {
        p_user: user,
        p_key_id: key.keyId,
        p_public_key: bytesToHex(key.publicKeySpki),
        p_environment: key.environment,
      })) === true,
    deviceKey: async (user, keyId) => {
      const row = first(await call(rpc, 'device_key', { p_user: user, p_key_id: keyId }));
      return row ? { publicKey: hexToBytes(String(row.public_key)), signCount: Number(row.sign_count) } : null;
    },
    advanceKey: async (user, keyId, counter) =>
      (await call(rpc, 'advance_device_key', { p_user: user, p_key_id: keyId, p_counter: counter })) === true,
    recordCheck: async (user, platform, passed, verdict) =>
      void (await call(rpc, 'record_device_check', { p_user: user, p_platform: platform, p_passed: passed, p_verdict: verdict })),
    banState: async (user) => {
      const row = first(await call(rpc, 'device_ban_state', { p_user: user }));
      return row ? { isSuspended: row.is_suspended === true, exempt: row.exempt === true, bansDevice: row.bans_device === true } : null;
    },
    suspendForBan: async (user) => (await call(rpc, 'suspend_for_device_ban', { p_user: user })) === true,
    hitRateLimit: async (bucket, limit, windowSeconds) =>
      (await call(rpc, 'hit_rate_limit', { p_bucket: bucket, p_limit: limit, p_window_seconds: windowSeconds })) === true,
    hasRecentDeviceCheck: async (user, maxAge) =>
      (await call(rpc, 'has_recent_device_check', { p_user: user, p_max_age_seconds: maxAge })) === true,
  };
}
