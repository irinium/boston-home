import { supabase } from '@/lib/supabase';

import { AfterMeetingError, answerCheckin, pendingCheckins } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;

beforeEach(() => jest.clearAllMocks());

it('lists the meetings waiting for an answer', async () => {
  const row = { meeting_id: 'm1', request_id: 'r1', other_id: 'u2', starts_at: '2026-11-20T10:00:00Z' };
  rpc.mockResolvedValueOnce({ data: [row], error: null }).mockResolvedValueOnce({ data: null, error: null });
  await expect(pendingCheckins()).resolves.toEqual([row]);
  await expect(pendingCheckins()).resolves.toEqual([]);
  expect(rpc).toHaveBeenCalledWith('pending_meeting_checkins');
});

it('saves an answer', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  await answerCheckin('m1', 'block');
  expect(rpc).toHaveBeenCalledWith('answer_meeting_checkin', { p_meeting_id: 'm1', p_answer: 'block' });
});

it('turns database errors into AfterMeetingError', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'meeting_not_found' } });
  await expect(answerCheckin('m1', 'ok')).rejects.toEqual(new AfterMeetingError('meeting_not_found'));
});
