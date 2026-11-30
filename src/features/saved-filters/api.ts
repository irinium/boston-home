import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { parseStored, toStored } from './domain/saved-filters';
import { type SavedFilter, SavedFiltersLimitError, type SavedFiltersStore } from './ports';

type Row = { id: string; name: string; filters: unknown };

const COLUMNS = 'id, name, filters';
const toSaved = (row: Row): SavedFilter => ({ id: row.id, name: row.name, filters: parseStored(row.filters) });

function fail(error: { message: string }): never {
  if (error.message.includes('saved_filters_limit')) throw new SavedFiltersLimitError();
  throw new ApiError(error.message);
}

/** Supabase adapter: the saved_filters table (RLS: each member sees only her own sets). */
export const supabaseSavedFilters: SavedFiltersStore = {
  async list() {
    const { data, error } = await supabase.from('saved_filters').select(COLUMNS).order('created_at', { ascending: false });
    if (error) fail(error);
    return ((data ?? []) as Row[]).map(toSaved);
  },
  async create(name, filters) {
    const { data, error } = await supabase
      .from('saved_filters')
      .insert({ name, filters: toStored(filters) })
      .select(COLUMNS)
      .single();
    if (error) fail(error);
    return toSaved(data as Row);
  },
  async remove(id) {
    const { error } = await supabase.from('saved_filters').delete().eq('id', id);
    if (error) fail(error);
  },
};
