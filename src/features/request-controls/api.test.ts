import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { supabaseRequestSettings } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));

const from = supabase.from as jest.Mock;

type Query = { select: jest.Mock; update: jest.Mock; eq: jest.Mock; maybeSingle: jest.Mock };

function query(result: { data?: unknown; error: { message: string } | null }): Query {
  const q = {} as Query;
  q.select = jest.fn(() => q);
  q.update = jest.fn(() => q);
  q.eq = jest.fn(() => (q.update.mock.calls.length > 0 ? Promise.resolve(result) : q));
  q.maybeSingle = jest.fn(() => Promise.resolve(result));
  from.mockReturnValue(q);
  return q;
}

beforeEach(() => from.mockReset());

it('loads the settings from the owner listing', async () => {
  const q = query({ data: { requests_verified_only: false, requests_max_km: 25, requests_met_only: true }, error: null });
  expect(await supabaseRequestSettings.load('me')).toEqual({ verifiedOnly: false, maxKm: 25, metOnly: true });
  expect(from).toHaveBeenCalledWith('listings');
  expect(q.eq).toHaveBeenCalledWith('owner_id', 'me');
});

it('returns null without a listing and throws database errors', async () => {
  query({ data: null, error: null });
  expect(await supabaseRequestSettings.load('me')).toBeNull();
  query({ data: null, error: { message: 'boom' } });
  await expect(supabaseRequestSettings.load('me')).rejects.toBeInstanceOf(ApiError);
});

it('saves the settings as columns', async () => {
  const q = query({ error: null });
  await supabaseRequestSettings.save('me', { verifiedOnly: true, maxKm: null, metOnly: false });
  expect(q.update).toHaveBeenCalledWith({ requests_verified_only: true, requests_max_km: null, requests_met_only: false });
  expect(q.eq).toHaveBeenCalledWith('owner_id', 'me');
  query({ error: { message: 'boom' } });
  await expect(supabaseRequestSettings.save('me', { verifiedOnly: true, maxKm: null, metOnly: false })).rejects.toThrow('boom');
});
