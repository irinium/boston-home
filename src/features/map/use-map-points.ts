import { useEffect, useState } from 'react';

import { fetchMapPoints } from '@/features/map/api';
import type { MapPoint } from '@/features/map/domain/cluster';
import type { Bounds } from '@/features/map/domain/geo';
import { loadMapPoints } from '@/features/map/domain/load';
import type { MapPointsSource } from '@/features/map/ports';
import { ApiError } from '@/lib/api';
import type { SearchFilters } from '@/lib/types';

type Loaded = { bounds: Bounds; filters: SearchFilters; reload: number };

/** Why the last load failed: the daily map budget, or anything else. */
export type MapLoadError = 'rate_limited' | 'failed';

export const loadErrorOf = (e: unknown): MapLoadError =>
  e instanceof ApiError && e.message === 'rate_limited' ? 'rate_limited' : 'failed';

/**
 * Points inside `bounds` for the current filters. Keeps the previous points on screen while
 * the next area loads, and ignores answers that arrive after the user has moved on.
 * `bounds` and `filters` must keep their identity until they really change.
 */
export function useMapPoints(bounds: Bounds, filters: SearchFilters, source: MapPointsSource = fetchMapPoints) {
  const [points, setPoints] = useState<MapPoint[]>([]);
  const [capped, setCapped] = useState(false);
  const [error, setError] = useState<MapLoadError | null>(null);
  const [reload, setReload] = useState(0);
  const [loadedFor, setLoadedFor] = useState<Loaded | null>(null);
  const loading = loadedFor?.bounds !== bounds || loadedFor.filters !== filters || loadedFor.reload !== reload;

  useEffect(() => {
    let current = true;
    loadMapPoints(source, bounds, filters)
      .then((result) => {
        if (!current) return;
        setPoints(result.points);
        setCapped(result.capped);
        setError(null);
      })
      .catch((e: unknown) => current && setError(loadErrorOf(e)))
      .finally(() => current && setLoadedFor({ bounds, filters, reload }));
    return () => {
      current = false;
    };
  }, [source, bounds, filters, reload]);

  return { points, capped, error, loading, retry: () => setReload((n) => n + 1) };
}
