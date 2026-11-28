import { reportActivity, shouldTouch, TOUCH_INTERVAL_MS } from './activity';

it('touches on the first beat and then at most once an hour', () => {
  expect(shouldTouch(null, 0)).toBe(true);
  expect(shouldTouch(0, TOUCH_INTERVAL_MS - 1)).toBe(false);
  expect(shouldTouch(0, TOUCH_INTERVAL_MS)).toBe(true);
});

describe('reportActivity', () => {
  const ports = (touch: () => Promise<string | null>) => ({ touch, notifyKept: jest.fn(), log: jest.fn() });

  it('tells her when a pending deletion was cancelled', async () => {
    const p = ports(async () => '2026-12-28T00:00:00Z');
    await reportActivity(p);
    expect(p.notifyKept).toHaveBeenCalledWith('2026-12-28T00:00:00Z');
  });

  it('stays silent without a warning', async () => {
    const p = ports(async () => null);
    await reportActivity(p);
    expect(p.notifyKept).not.toHaveBeenCalled();
  });

  it('logs instead of throwing when the call fails', async () => {
    const p = ports(() => Promise.reject(new Error('offline')));
    await expect(reportActivity(p)).resolves.toBeUndefined();
    expect(p.log).toHaveBeenCalledWith('touch_activity failed', 'Error: offline');
  });
});
