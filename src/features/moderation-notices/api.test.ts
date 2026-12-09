import { supabase } from '@/lib/supabase';

import { myModerationNotices } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;

beforeEach(() => rpc.mockReset());

it('reads her notices and maps them', async () => {
  rpc.mockResolvedValueOnce({
    data: [{ id: 'n1', restriction: 'listing_hidden', ground: 'commerce', statement: null, automated: false,
      created_at: '2027-01-02T10:00:00Z', lifted_at: null, reviewed_at: '2027-01-03T10:00:00Z' }],
    error: null,
  });
  await expect(myModerationNotices()).resolves.toEqual([{ id: 'n1', restriction: 'listing_hidden', ground: 'commerce',
    statement: null, automated: false, createdAt: '2027-01-02T10:00:00Z', liftedAt: null, reviewedAt: '2027-01-03T10:00:00Z' }]);
  expect(rpc).toHaveBeenCalledWith('my_moderation_notices');
});

it('returns none for no data and throws on an error', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: null });
  await expect(myModerationNotices()).resolves.toEqual([]);
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
  await expect(myModerationNotices()).rejects.toThrow('boom');
});
