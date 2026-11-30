import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { supabaseSavedFilters } from './api';
import { SavedFiltersLimitError } from './ports';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));

const from = supabase.from as jest.Mock;

type Result = { data?: unknown; error: { message: string } | null };
type Query = Record<'select' | 'order' | 'insert' | 'single' | 'delete' | 'eq', jest.Mock>;

function query(result: Result): Query {
  const q = {} as Query;
  const done = () => Promise.resolve(result);
  q.select = jest.fn(() => q);
  q.insert = jest.fn(() => q);
  q.delete = jest.fn(() => q);
  q.order = jest.fn(done);
  q.single = jest.fn(done);
  q.eq = jest.fn(done);
  from.mockReturnValue(q);
  return q;
}

beforeEach(() => from.mockReset());

it('lists the sets newest first and marks invalid ones', async () => {
  const q = query({
    data: [
      { id: 's1', name: 'Kyiv', filters: { country: 'UA' } },
      { id: 's2', name: 'Old', filters: { sort: 'random' } },
    ],
    error: null,
  });
  expect(await supabaseSavedFilters.list()).toEqual([
    { id: 's1', name: 'Kyiv', filters: { country: 'UA' } },
    { id: 's2', name: 'Old', filters: null },
  ]);
  expect(from).toHaveBeenCalledWith('saved_filters');
  expect(q.order).toHaveBeenCalledWith('created_at', { ascending: false });
  query({ data: null, error: null });
  expect(await supabaseSavedFilters.list()).toEqual([]);
});

it('creates a set from the stored shape', async () => {
  const q = query({ data: { id: 's3', name: 'Mine', filters: { noPets: true } }, error: null });
  expect(await supabaseSavedFilters.create('Mine', { noPets: true, offset: 20, languages: [] })).toEqual({
    id: 's3',
    name: 'Mine',
    filters: { noPets: true },
  });
  expect(q.insert).toHaveBeenCalledWith({ name: 'Mine', filters: { noPets: true } });
});

it('deletes a set', async () => {
  const q = query({ error: null });
  await supabaseSavedFilters.remove('s1');
  expect(q.delete).toHaveBeenCalled();
  expect(q.eq).toHaveBeenCalledWith('id', 's1');
});

it('maps the limit and other errors', async () => {
  query({ data: null, error: { message: 'saved_filters_limit' } });
  await expect(supabaseSavedFilters.create('X', {})).rejects.toBeInstanceOf(SavedFiltersLimitError);
  query({ data: null, error: { message: 'boom' } });
  await expect(supabaseSavedFilters.list()).rejects.toBeInstanceOf(ApiError);
  query({ error: { message: 'boom' } });
  await expect(supabaseSavedFilters.remove('s1')).rejects.toBeInstanceOf(ApiError);
});
