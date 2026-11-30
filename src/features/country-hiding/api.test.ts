import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { supabaseHiddenCountries } from './api';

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

it('loads the hidden countries and the listing country', async () => {
  const q = query({ data: { hidden_in_countries: ['RU'], country_code: 'pl' }, error: null });
  expect(await supabaseHiddenCountries.load('me')).toEqual({ codes: ['RU'], ownCountry: 'PL' });
  expect(q.eq).toHaveBeenCalledWith('owner_id', 'me');
  query({ data: { hidden_in_countries: null, country_code: 'UA' }, error: null });
  expect(await supabaseHiddenCountries.load('me')).toEqual({ codes: [], ownCountry: 'UA' });
});

it('returns null without a listing and throws database errors', async () => {
  query({ data: null, error: null });
  expect(await supabaseHiddenCountries.load('me')).toBeNull();
  query({ data: null, error: { message: 'boom' } });
  await expect(supabaseHiddenCountries.load('me')).rejects.toBeInstanceOf(ApiError);
});

it('saves the codes', async () => {
  const q = query({ error: null });
  await supabaseHiddenCountries.save('me', ['RU', 'BY']);
  expect(q.update).toHaveBeenCalledWith({ hidden_in_countries: ['RU', 'BY'] });
  query({ error: { message: 'boom' } });
  await expect(supabaseHiddenCountries.save('me', [])).rejects.toThrow('boom');
});
