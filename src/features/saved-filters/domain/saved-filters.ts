import { z } from 'zod';

import { AGE_BANDS, CHILD_AGE_BANDS, LIVING, MOVE_IN } from '@/lib/options';
import type { SearchFilters } from '@/lib/types';

export const MAX_SAVED_FILTERS = 10;
export const MAX_NAME_LENGTH = 40;

/** Search sorts, in the order the filters screen offers them. */
export const SORTS = ['newest', 'nearest', 'age', 'best_match'] as const satisfies readonly NonNullable<SearchFilters['sort']>[];

// The stored shape of a filter set. It is validated when a set is reopened, because it may have
// been saved by an older or newer app version. Paging is never stored.
const storedFilters = z.object({
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  hasChildren: z.boolean().optional(),
  iHaveChildren: z.boolean().optional(),
  noPets: z.boolean().optional(),
  noSmoking: z.boolean().optional(),
  ageBands: z.array(z.enum(AGE_BANDS)).optional(),
  childAges: z.array(z.enum(CHILD_AGE_BANDS)).optional(),
  maxChildren: z.number().int().min(0).max(10).optional(),
  languages: z.array(z.string().max(8)).max(16).optional(),
  living: z.array(z.enum(LIVING)).optional(),
  moveIn: z.array(z.enum(MOVE_IN)).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  radiusKm: z.number().int().positive().optional(),
  sort: z.enum(SORTS).optional(),
  // Only applied for trusted members, like the live filter (search_listings ignores it otherwise).
  metInVideo: z.boolean().optional(),
});

/** A filter set as it is stored: no paging, no empty values. */
export function toStored(filters: SearchFilters): SearchFilters {
  const { offset: _offset, ...rest } = filters;
  return Object.fromEntries(
    Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)),
  ) as SearchFilters;
}

/** The filter set to reopen, or null when it is not a valid set (it can then only be deleted). */
export function parseStored(value: unknown): SearchFilters | null {
  const parsed = storedFilters.safeParse(value);
  if (!parsed.success) return null;
  const f = parsed.data;
  // A point without a radius (or half a point) would not search "near me" as it did when saved.
  if ((f.lat === undefined) !== (f.lng === undefined)) return null;
  if (f.sort === 'nearest' && f.lat === undefined) return null;
  return toStored(f);
}

/** The trimmed name, or null when it is empty or too long. */
export function validName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_NAME_LENGTH ? trimmed : null;
}
