import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { fetchListingDetail, supabaseListingActions } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));

const rpc = supabase.rpc as jest.Mock;

it('loads photo paths through the budgeted function', async () => {
  rpc.mockResolvedValue({ data: [{ photo_paths: ['o1/a.jpg'] }], error: null });
  expect(await fetchListingDetail('l1')).toEqual({ photoPaths: ['o1/a.jpg'] });
  expect(rpc).toHaveBeenCalledWith('listing_detail', { p_id: 'l1' });
  rpc.mockResolvedValue({ data: [{ photo_paths: null }], error: null });
  expect(await fetchListingDetail('l1')).toEqual({ photoPaths: [] });
});

it('gives null for a listing that is not open and throws errors', async () => {
  rpc.mockResolvedValue({ data: [], error: null });
  expect(await fetchListingDetail('l1')).toBeNull();
  rpc.mockResolvedValue({ data: null, error: null });
  expect(await fetchListingDetail('l1')).toBeNull();
  rpc.mockResolvedValue({ data: null, error: { message: 'rate_limited' } });
  await expect(fetchListingDetail('l1')).rejects.toEqual(new ApiError('rate_limited'));
});

it('blocks and reports by listing id', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  await supabaseListingActions.block('l1');
  expect(rpc).toHaveBeenCalledWith('block_listing_owner', { p_listing_id: 'l1' });
  await supabaseListingActions.report('l1', 'fake', 'Stolen photos');
  expect(rpc).toHaveBeenCalledWith('report_listing', { p_listing_id: 'l1', p_reason: 'fake', p_details: 'Stolen photos' });
  rpc.mockResolvedValue({ data: null, error: { message: 'listing_unavailable' } });
  await expect(supabaseListingActions.block('l1')).rejects.toBeInstanceOf(ApiError);
  await expect(supabaseListingActions.report('l1', 'fake', '')).rejects.toBeInstanceOf(ApiError);
});
