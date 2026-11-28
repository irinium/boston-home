import { supabase } from '@/lib/supabase';

import { hasMetBefore } from './api';

type Query = Record<'select' | 'eq' | 'or' | 'lt' | 'limit', jest.Mock>;

jest.mock('@/lib/supabase', () => {
  const q = {} as Record<string, jest.Mock>;
  for (const k of ['select', 'eq', 'or', 'lt']) q[k] = jest.fn(() => q);
  q.limit = jest.fn();
  return { supabase: { from: jest.fn(() => q) } };
});

const query = () => (supabase.from as jest.Mock)() as Query;

it('looks for an earlier completed meeting with her', async () => {
  const q = query();
  (supabase.from as jest.Mock).mockClear();
  q.limit.mockResolvedValue({ data: [{ id: 'm0' }], error: null });
  await expect(hasMetBefore('her', '2026-12-01T10:00:00Z')).resolves.toBe(true);
  expect(supabase.from).toHaveBeenCalledWith('meetings');
  expect(q.eq).toHaveBeenCalledWith('status', 'completed');
  expect(q.or).toHaveBeenCalledWith('owner_id.eq.her,requester_id.eq.her');
  expect(q.lt).toHaveBeenCalledWith('starts_at', '2026-12-01T10:00:00Z');
  q.limit.mockResolvedValue({ data: [], error: null });
  await expect(hasMetBefore('her', 'x')).resolves.toBe(false);
  q.limit.mockResolvedValue({ data: null, error: null });
  await expect(hasMetBefore('her', 'x')).resolves.toBe(false);
  q.limit.mockResolvedValue({ data: null, error: { message: 'boom' } });
  await expect(hasMetBefore('her', 'x')).rejects.toThrow('boom');
});
