import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { fromRow, type RequestSettingsRow, toRow } from './domain/settings';
import type { RequestSettingsStore } from './ports';

const COLUMNS = 'requests_verified_only, requests_max_km, requests_met_only';

/** Supabase adapter: the settings are columns of the owner's listing (RLS: owner only writes). */
export const supabaseRequestSettings: RequestSettingsStore = {
  async load(ownerId) {
    const { data, error } = await supabase.from('listings').select(COLUMNS).eq('owner_id', ownerId).maybeSingle();
    if (error) throw new ApiError(error.message);
    return data ? fromRow(data as RequestSettingsRow) : null;
  },
  async save(ownerId, settings) {
    const { error } = await supabase.from('listings').update(toRow(settings)).eq('owner_id', ownerId);
    if (error) throw new ApiError(error.message);
  },
};
