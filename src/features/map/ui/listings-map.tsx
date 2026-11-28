import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { ListingCard } from '@/components/listing-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { fetchMapCards } from '@/features/map/api';
import { type Cluster, clusterAction, clusterPoints } from '@/features/map/domain/cluster';
import { boundsKey, initialRegion, type Region, regionToBounds } from '@/features/map/domain/geo';
import { loadCards } from '@/features/map/domain/load';
import { loadErrorOf, type MapLoadError, useMapPoints } from '@/features/map/use-map-points';
import { useTheme } from '@/hooks/use-theme';
import { activeFilterCount } from '@/lib/filter-store';
import { listingCache } from '@/lib/listing-cache';
import type { ListingSummary, SearchFilters } from '@/lib/types';

import { MapCanvas } from './map-canvas';

const cardDeps = { cards: fetchMapCards, store: listingCache };

/** The map for trusted members: loads the visible area, clusters it and routes taps. */
export function ListingsMap({ filters }: { filters: SearchFilters }) {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const [start] = useState(() => initialRegion(filters));
  const [region, setRegion] = useState(start);
  const [bounds, setBounds] = useState(() => regionToBounds(start));
  const [focus, setFocus] = useState<Region | null>(null);
  const [group, setGroup] = useState<ListingSummary[]>([]);
  const [opening, setOpening] = useState(false);
  const [cardError, setCardError] = useState<MapLoadError | null>(null);
  const { points, capped, error, loading, retry } = useMapPoints(bounds, filters);
  const clusters = clusterPoints(points, region);
  const active = activeFilterCount(filters);

  const onRegionChange = (next: Region) => {
    setRegion(next);
    const nextBounds = regionToBounds(next);
    if (boundsKey(nextBounds) !== boundsKey(bounds)) setBounds(nextBounds);
  };

  const showCards = async (ids: string[], open: boolean) => {
    setOpening(true);
    setCardError(null);
    try {
      const cards = await loadCards(cardDeps, ids, filters);
      if (open && cards[0]) router.push({ pathname: '/listing/[id]', params: { id: cards[0].id } });
      else if (!open) setGroup(cards);
    } catch (e) {
      setCardError(loadErrorOf(e));
    } finally {
      setOpening(false);
    }
  };

  const onPressCluster = (cluster: Cluster) => {
    const action = clusterAction(cluster, region, points);
    if (action.type === 'open') void showCards([action.id], true);
    else if (action.type === 'zoom') setFocus(action.region);
    else void showCards(action.ids, false);
  };

  const failure = cardError ?? (loading ? null : error);
  const status = loading ? null : capped ? 'capped' : points.length === 0 && !error ? 'empty' : null;

  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      <MapCanvas
        initialRegion={start}
        focus={focus}
        clusters={clusters}
        onRegionChange={onRegionChange}
        onPressCluster={onPressCluster}
        markerLabel={(count) => t('map.markerLabel', { count })}
      />

      <View style={styles.top} pointerEvents="box-none">
        <Button
          label={active > 0 ? `${t('filters.open')} (${active})` : t('filters.open')}
          variant="secondary"
          onPress={() => router.push('/filters')}
        />
        <Card style={styles.note}>
          <ThemedText type="small" themeColor="textSecondary">
            {t('map.approximate')}
          </ThemedText>
          {(loading || opening) && <ActivityIndicator testID="map-loading" />}
          {failure && (
            <>
              <ThemedText type="small">{t(failure === 'rate_limited' ? 'map.rateLimited' : 'common.error')}</ThemedText>
              {failure === 'failed' && !cardError && <Button label={t('common.retry')} variant="secondary" onPress={retry} />}
            </>
          )}
          {status === 'capped' && <ThemedText type="small">{t('map.capped')}</ThemedText>}
          {status === 'empty' && <ThemedText type="small">{t('map.empty')}</ThemedText>}
        </Card>
      </View>

      {group.length > 0 && (
        <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <View style={styles.sheetHeader}>
            <ThemedText type="smallBold">{t('map.here', { count: group.length })}</ThemedText>
            <Button label={t('map.close')} variant="secondary" onPress={() => setGroup([])} />
          </View>
          <ScrollView contentContainerStyle={{ gap: Spacing.three }}>
            {group.map((item) => (
              <ListingCard key={item.id} item={item} />
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { position: 'absolute', top: Spacing.three, left: Spacing.three, right: Spacing.three, gap: Spacing.two },
  note: { gap: Spacing.two, padding: Spacing.three },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '50%',
    padding: Spacing.three,
    gap: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
