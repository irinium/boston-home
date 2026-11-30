import type { SearchFilters } from '@/lib/types';

/** `filters` is null when the stored set is no longer valid. */
export type SavedFilter = { id: string; name: string; filters: SearchFilters | null };

export type SavedFiltersStore = {
  /** Newest first. */
  list(): Promise<SavedFilter[]>;
  create(name: string, filters: SearchFilters): Promise<SavedFilter>;
  remove(id: string): Promise<void>;
};

/** The member already has the maximum number of saved sets. */
export class SavedFiltersLimitError extends Error {}
