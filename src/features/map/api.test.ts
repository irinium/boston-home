import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { fetchMapCards, fetchMapPoints } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));

const rpc = supabase.rpc as jest.Mock;
const bounds = { south: 1, west: 2, north: 3, east: 4 };

beforeEach(() => rpc.mockReset());

it('calls map_listings with the box and every filter, and returns points', async () => {
  rpc.mockResolvedValue({ data: [{ id: 'l1', approx_lat: 41.9, approx_lng: 12.5 }], error: null });
  const result = await fetchMapPoints(bounds, {
    country: 'it',
    hasChildren: true,
    iHaveChildren: true,
    noPets: true,
    noSmoking: false,
    ageBands: ['35_44'],
    childAges: ['0_3'],
    maxChildren: 2,
    languages: ['uk'],
    living: ['my_place'],
    moveIn: ['asap'],
    lat: 41.9,
    lng: 12.5,
    radiusKm: 25,
  });
  expect(result).toEqual([{ id: 'l1', latitude: 41.9, longitude: 12.5 }]);
  expect(rpc).toHaveBeenCalledWith('map_listings', {
    p_south: 1,
    p_west: 2,
    p_north: 3,
    p_east: 4,
    p_country: 'it',
    p_has_children: true,
    p_i_have_children: true,
    p_no_pets: true,
    p_no_smoking: false,
    p_age_bands: ['35_44'],
    p_child_ages: ['0_3'],
    p_max_children: 2,
    p_languages: ['uk'],
    p_living: ['my_place'],
    p_move_in: ['asap'],
    p_lat: 41.9,
    p_lng: 12.5,
    p_radius_km: 25,
    p_limit: 200,
  });
});

it('sends nulls for unset filters and handles empty data', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  expect(await fetchMapPoints(bounds, { ageBands: [] })).toEqual([]);
  expect(rpc.mock.calls[0][1]).toMatchObject({ p_country: null, p_age_bands: null, p_lat: null, p_radius_km: null });
});

it('loads cards by id with an optional distance origin', async () => {
  rpc.mockResolvedValue({ data: [{ id: 'l1' }], error: null });
  expect(await fetchMapCards(['l1'], { lat: 1, lng: 2 })).toEqual([{ id: 'l1' }]);
  expect(rpc).toHaveBeenCalledWith('map_listing_cards', { p_ids: ['l1'], p_lat: 1, p_lng: 2 });
  rpc.mockResolvedValue({ data: null, error: null });
  expect(await fetchMapCards(['l1'], {})).toEqual([]);
  expect(rpc).toHaveBeenLastCalledWith('map_listing_cards', { p_ids: ['l1'], p_lat: null, p_lng: null });
});

it('raises the database error code', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'rate_limited' } });
  await expect(fetchMapPoints(bounds, {})).rejects.toThrow(new ApiError('rate_limited'));
  await expect(fetchMapCards(['x'], {})).rejects.toBeInstanceOf(ApiError);
});
