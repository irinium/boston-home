import { DEVICE_CHECK_MAX_AGE_SECONDS, guard, integrityMode, LIMITS, type GuardPorts } from './device-guard';

const ports = (over: Partial<GuardPorts> = {}): GuardPorts => ({
  hitRateLimit: jest.fn(async (_b: string, _l: number, _w: number) => true),
  hasRecentDeviceCheck: jest.fn(async (_u: string, _a: number) => true),
  mode: 'enforce',
  log: jest.fn(),
  ...over,
});

describe('integrityMode', () => {
  it('reads report and enforce, and defaults to off', () => {
    expect(integrityMode('report')).toBe('report');
    expect(integrityMode('enforce')).toBe('enforce');
    expect(integrityMode(undefined)).toBe('off');
    expect(integrityMode('ENFORCE')).toBe('off');
  });
});

describe('guard', () => {
  it('lets a request within the limit through, keyed by function and user', async () => {
    const p = ports();
    expect(await guard(p, 'u1', { limit: LIMITS.meetingJoin })).toBeNull();
    expect(p.hitRateLimit).toHaveBeenCalledWith('meeting-join:u1', 30, 600);
    expect(p.hasRecentDeviceCheck).not.toHaveBeenCalled();
  });

  it('refuses a request over the limit', async () => {
    const reply = await guard(ports({ hitRateLimit: async () => false }), 'u1', { limit: LIMITS.deleteAccount });
    expect(reply).toEqual({ status: 429, body: { error: 'rate_limited', retry_after: 3600 } });
  });

  it('lets requests through when the counter is down', async () => {
    const p = ports({ hitRateLimit: async () => Promise.reject(new Error('db down')) });
    expect(await guard(p, 'u1', { limit: LIMITS.meetingJoin })).toBeNull();
    expect(p.log).toHaveBeenCalledWith('rate limit unavailable', 'Error: db down');
  });

  it('requires a recent device check only when enforcing', async () => {
    const none = async () => false;
    expect(await guard(ports({ hasRecentDeviceCheck: none }), 'u1', { limit: LIMITS.meetingJoin, requireDevice: true })).toEqual({
      status: 403,
      body: { error: 'device_check_required' },
    });
    expect(await guard(ports({ hasRecentDeviceCheck: none, mode: 'report' }), 'u1', { limit: LIMITS.meetingJoin, requireDevice: true })).toBeNull();
    const p = ports();
    expect(await guard(p, 'u1', { limit: LIMITS.meetingJoin, requireDevice: true })).toBeNull();
    expect(p.hasRecentDeviceCheck).toHaveBeenCalledWith('u1', DEVICE_CHECK_MAX_AGE_SECONDS);
  });

  it('fails closed when the device check cannot be read', async () => {
    const p = ports({ hasRecentDeviceCheck: async () => Promise.reject(new Error('x')) });
    expect((await guard(p, 'u1', { limit: LIMITS.meetingJoin, requireDevice: true }))?.status).toBe(403);
  });
});
