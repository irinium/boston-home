import { bytesToHex, deviceDb, hexToBytes, type Rpc } from './device-db';

const fake = (data: unknown, error: { message: string } | null = null) => {
  const rpc = jest.fn(async (_fn: string, _args: Record<string, unknown>) => ({ data, error }));
  return { rpc, db: deviceDb(rpc as Rpc) };
};

describe('deviceDb', () => {
  it('maps every port to its RPC', async () => {
    const t = fake(true);
    expect(await t.db.consumeChallenge('u', 'c')).toBe(true);
    expect(t.rpc).toHaveBeenLastCalledWith('consume_device_challenge', { p_user: 'u', p_challenge: 'c' });
    expect(await t.db.registerKey('u', { keyId: 'k', publicKeySpki: new Uint8Array([1, 255]), environment: 'production' })).toBe(true);
    expect(t.rpc).toHaveBeenLastCalledWith('register_device_key', { p_user: 'u', p_key_id: 'k', p_public_key: '\\x01ff', p_environment: 'production' });
    expect(await t.db.advanceKey('u', 'k', 3)).toBe(true);
    expect(t.rpc).toHaveBeenLastCalledWith('advance_device_key', { p_user: 'u', p_key_id: 'k', p_counter: 3 });
    await t.db.recordCheck('u', 'ios', true, 'ok');
    expect(t.rpc).toHaveBeenLastCalledWith('record_device_check', { p_user: 'u', p_platform: 'ios', p_passed: true, p_verdict: 'ok' });
    expect(await t.db.suspendForBan('u')).toBe(true);
    expect(await t.db.hitRateLimit('b', 2, 60)).toBe(true);
    expect(t.rpc).toHaveBeenLastCalledWith('hit_rate_limit', { p_bucket: 'b', p_limit: 2, p_window_seconds: 60 });
    expect(await t.db.hasRecentDeviceCheck('u', 10)).toBe(true);
    expect(t.rpc).toHaveBeenLastCalledWith('has_recent_device_check', { p_user: 'u', p_max_age_seconds: 10 });
  });

  it('reads rows', async () => {
    expect(await fake('abc').db.issueChallenge('u')).toBe('abc');
    expect(await fake([{ public_key: '\\x0a0b', sign_count: 4 }]).db.deviceKey('u', 'k')).toEqual({ publicKey: new Uint8Array([10, 11]), signCount: 4 });
    expect(await fake([]).db.deviceKey('u', 'k')).toBeNull();
    expect(await fake(null).db.deviceKey('u', 'k')).toBeNull();
    expect(await fake([{ is_suspended: true, exempt: false, bans_device: true }]).db.banState('u')).toEqual({ isSuspended: true, exempt: false, bansDevice: true });
    expect(await fake([]).db.banState('u')).toBeNull();
  });

  it('throws database errors with the function name', async () => {
    await expect(fake(null, { message: 'boom' }).db.suspendForBan('u')).rejects.toThrow('suspend_for_device_ban: boom');
  });
});

describe('bytea', () => {
  it('round-trips and refuses junk', () => {
    expect(hexToBytes(bytesToHex(new Uint8Array([0, 16, 255])))).toEqual(new Uint8Array([0, 16, 255]));
    expect(hexToBytes('0102')).toEqual(new Uint8Array([1, 2]));
    expect(hexToBytes('\\x')).toEqual(new Uint8Array([]));
    expect(() => hexToBytes('\\x0')).toThrow();
    expect(() => hexToBytes('zz')).toThrow();
  });
});
