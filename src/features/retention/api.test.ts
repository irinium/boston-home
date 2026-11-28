import { supabase } from '@/lib/supabase';

import { touchActivity } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;

it('reports activity and returns a cancelled deletion date', async () => {
  rpc.mockResolvedValue({ data: '2026-12-28T00:00:00Z', error: null });
  await expect(touchActivity()).resolves.toBe('2026-12-28T00:00:00Z');
  expect(rpc).toHaveBeenCalledWith('touch_activity');
  rpc.mockResolvedValue({ data: null, error: null });
  await expect(touchActivity()).resolves.toBeNull();
  rpc.mockResolvedValue({ data: null, error: { message: 'not_authenticated' } });
  await expect(touchActivity()).rejects.toThrow('not_authenticated');
});
