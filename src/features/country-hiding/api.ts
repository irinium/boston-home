import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import type { HiddenCountriesStore } from './ports';

/** Supabase adapter: a column of the owner's listing (RLS: only she writes it). */
export const supabaseHiddenCountries: HiddenCountriesStore = {
  async load(ownerId) {
    const { data, error } = await supabase
      .from('listings')
      .select('hidden_in_countries, country_code')
      .eq('owner_id', ownerId)
      .maybeSingle();
    if (error) throw new ApiError(error.message);
    if (!data) return null;
    const row = data as { hidden_in_countries: string[] | null; country_code: string };
    return { codes: row.hidden_in_countries ?? [], ownCountry: row.country_code.toUpperCase() };
  },
  async save(ownerId, codes) {
    const { error } = await supabase.from('listings').update({ hidden_in_countries: codes }).eq('owner_id', ownerId);
    if (error) throw new ApiError(error.message);
  },
};
