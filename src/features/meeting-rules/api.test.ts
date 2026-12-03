import { supabase } from '@/lib/supabase';

import { clearMeetingRules, loadMeetingRules } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;

const RAW = {
  join_opens_before_minutes: 10,
  join_closes_after_minutes: 720,
  reserved_minutes: 60,
  booking_notice_minutes: 30,
  booking_step_minutes: 30,
  join_errors: ['too_early'],
  booking_errors: ['too_soon'],
};

beforeEach(() => {
  rpc.mockReset();
  clearMeetingRules();
});

it('reads the rules once and shares them', async () => {
  rpc.mockResolvedValue({ data: RAW, error: null });
  const first = await loadMeetingRules();
  const second = await loadMeetingRules();
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith('meeting_rules');
  expect(second).toBe(first);
  expect(first.joinOpensBeforeMs).toBe(600_000);
});

it('tries again after a failed read', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } }).mockResolvedValueOnce({ data: RAW, error: null });
  await expect(loadMeetingRules()).rejects.toThrow('offline');
  await expect(loadMeetingRules()).resolves.toMatchObject({ reservedMs: 3_600_000 });
  expect(rpc).toHaveBeenCalledTimes(2);
});

it('refuses a malformed answer', async () => {
  rpc.mockResolvedValue({ data: { reserved_minutes: 60 }, error: null });
  await expect(loadMeetingRules()).rejects.toThrow();
});
