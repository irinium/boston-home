import type { MapPoint } from '@/features/map/domain/cluster';
import type { Bounds } from '@/features/map/domain/geo';
import type { ListingSummary, SearchFilters } from '@/lib/types';

/** Filters that make sense on a map: paging and sorting do not. */
export type MapFilters = Omit<SearchFilters, 'offset' | 'sort'>;

/** Approximate points (no text, no photos) of the listings inside the box. */
export type MapPointsSource = (bounds: Bounds, filters: MapFilters) => Promise<MapPoint[]>;

/** The cards behind some points, with distance bands from `near` when it is set. */
export type MapCardsSource = (ids: string[], near: { lat?: number; lng?: number }) => Promise<ListingSummary[]>;

/** Keeps loaded listings so the detail screen opens without another request. */
export type ListingStore = {
  put(items: ListingSummary[]): void;
  get(id: string): ListingSummary | undefined;
};
