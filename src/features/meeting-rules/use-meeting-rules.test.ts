import { renderHook, waitFor } from '@testing-library/react-native';

import { parseMeetingRules } from './domain/rules';
import { useMeetingRules } from './use-meeting-rules';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const RULES = parseMeetingRules({
  join_opens_before_minutes: 10,
  join_closes_after_minutes: 720,
  reserved_minutes: 60,
  booking_notice_minutes: 30,
  booking_step_minutes: 30,
  join_errors: [],
  booking_errors: [],
});

it('gives the rules once they are read', async () => {
  const load = jest.fn().mockResolvedValue(RULES);
  const { result } = await renderHook(() => useMeetingRules(load));
  await waitFor(() => expect(result.current).toBe(RULES));
});

it('stays null when they cannot be read', async () => {
  const load = jest.fn().mockRejectedValue(new Error('offline'));
  const { result } = await renderHook(() => useMeetingRules(load));
  await waitFor(() => expect(load).toHaveBeenCalled());
  expect(result.current).toBeNull();
});
