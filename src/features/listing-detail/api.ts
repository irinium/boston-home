import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import type { ListingActions, ListingDetailSource } from './ports';

type Row = { photo_paths: string[] | null };

/** Supabase adapter: `listing_detail` (trusted members only, the daily card budget of the map). */
export const fetchListingDetail: ListingDetailSource = async (listingId) => {
  const { data, error } = await supabase.rpc('listing_detail', { p_id: listingId });
  if (error) throw new ApiError(error.message);
  const row = ((data ?? []) as Row[])[0];
  return row ? { photoPaths: row.photo_paths ?? [] } : null;
};

/** Supabase adapter: `block_listing_owner` and `report_listing` (outside the daily budget). */
export const supabaseListingActions: ListingActions = {
  async block(listingId) {
    const { error } = await supabase.rpc('block_listing_owner', { p_listing_id: listingId });
    if (error) throw new ApiError(error.message);
  },
  async report(listingId, reason, details) {
    const { error } = await supabase.rpc('report_listing', { p_listing_id: listingId, p_reason: reason, p_details: details });
    if (error) throw new ApiError(error.message);
  },
};
