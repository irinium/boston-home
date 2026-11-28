import type { ListingStore, MapCardsSource, MapFilters, MapPointsSource } from '@/features/map/ports';
import type { ListingSummary, SearchFilters } from '@/lib/types';

import type { MapPoint } from './cluster';
import type { Bounds } from './geo';

/** The most points one map query returns (the database caps it as well). */
export const MAP_LIMIT = 200;

/** The most cards one request loads (the database refuses more). */
export const CARD_BATCH = 20;

export type MapResult = {
  points: MapPoint[];
  /** True when the area has more listings than one query returns: zoom in to see them all. */
  capped: boolean;
};

export function mapFilters({ offset: _offset, sort: _sort, ...rest }: SearchFilters): MapFilters {
  return rest;
}

/** Use case: the points in view for the current filters. */
export async function loadMapPoints(source: MapPointsSource, bounds: Bounds, filters: SearchFilters): Promise<MapResult> {
  const points = await source(bounds, mapFilters(filters));
  return { points, capped: points.length >= MAP_LIMIT };
}

/**
 * Use case: the cards for some points, in the given order. Cards already in the store are not
 * requested again, which also spares the member's daily card budget.
 */
export async function loadCards(
  deps: { cards: MapCardsSource; store: ListingStore },
  ids: readonly string[],
  filters: SearchFilters,
): Promise<ListingSummary[]> {
  const wanted = ids.slice(0, CARD_BATCH);
  const missing = wanted.filter((id) => !deps.store.get(id));
  if (missing.length > 0) deps.store.put(await deps.cards(missing, { lat: filters.lat, lng: filters.lng }));
  return wanted.map((id) => deps.store.get(id)).filter((item): item is ListingSummary => item !== undefined);
}
