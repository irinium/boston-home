import type { MapCardsSource, MapPointsSource } from '@/features/map/ports';
import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { ListingSummary } from '@/lib/types';

import { MAP_LIMIT } from './domain/load';

const nonEmpty = <T>(list: T[] | undefined): T[] | null => (list && list.length > 0 ? list : null);

type PointRow = { id: string; approx_lat: number; approx_lng: number };

/** Supabase adapter: `map_listings` (trusted members only, daily budget of distinct points). */
export const fetchMapPoints: MapPointsSource = async (bounds, f) => {
  const { data, error } = await supabase.rpc('map_listings', {
    p_south: bounds.south,
    p_west: bounds.west,
    p_north: bounds.north,
    p_east: bounds.east,
    p_country: f.country || null,
    p_has_children: f.hasChildren ?? null,
    p_i_have_children: f.iHaveChildren ?? null,
    p_no_pets: f.noPets ?? null,
    p_no_smoking: f.noSmoking ?? null,
    p_age_bands: nonEmpty(f.ageBands),
    p_child_ages: nonEmpty(f.childAges),
    p_max_children: f.maxChildren ?? null,
    p_languages: nonEmpty(f.languages),
    p_living: nonEmpty(f.living),
    p_move_in: nonEmpty(f.moveIn),
    p_lat: f.lat ?? null,
    p_lng: f.lng ?? null,
    p_radius_km: f.radiusKm ?? null,
    p_limit: MAP_LIMIT,
  });
  if (error) throw new ApiError(error.message);
  return ((data ?? []) as PointRow[]).map((r) => ({ id: r.id, latitude: r.approx_lat, longitude: r.approx_lng }));
};

/** Supabase adapter: `map_listing_cards` (up to 20 ids, daily budget of distinct cards). */
export const fetchMapCards: MapCardsSource = async (ids, near) => {
  const { data, error } = await supabase.rpc('map_listing_cards', {
    p_ids: ids,
    p_lat: near.lat ?? null,
    p_lng: near.lng ?? null,
  });
  if (error) throw new ApiError(error.message);
  return (data ?? []) as ListingSummary[];
};
