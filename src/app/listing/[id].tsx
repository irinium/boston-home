import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { supabaseListingActions } from '@/features/listing-detail/api';
import { ListingDetailView } from '@/features/listing-detail/components/listing-detail-view';
import { useListingDetail } from '@/features/listing-detail/use-listing-detail';
import { signedPhotoUrls } from '@/lib/api';
import { listingCache } from '@/lib/listing-cache';
import { useAuth } from '@/providers/auth';

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { session, account } = useAuth();
  const item = listingCache.get(id);
  const trusted = account?.trusted === true;
  // Photos come from the server under the daily budget; guests never get them. Report and block
  // work by listing id, so they never depend on that budget.
  const detailState = useListingDetail(id, trusted && !!item);
  const detail = detailState.kind === 'ready' ? detailState.detail : null;
  const [photos, setPhotos] = useState<string[]>([]);

  useEffect(() => {
    if (!detail || detail.photoPaths.length === 0) return;
    let current = true;
    signedPhotoUrls('listing-photos', detail.photoPaths).then((urls) => current && setPhotos(urls));
    return () => {
      current = false;
    };
  }, [detail]);

  if (!item) {
    return (
      <Screen>
        <ThemedText>{t('request.errors.listing_unavailable')}</ThemedText>
      </Screen>
    );
  }

  const onBlock = () => {
    if (!session || !item) return;
    Alert.alert(t('listing.block'), '', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('listing.block'),
        style: 'destructive',
        onPress: async () => {
          await supabaseListingActions.block(item.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        <ListingDetailView item={item} photos={photos} trusted={trusted} rateLimited={detailState.kind === 'rate_limited'} />

        <Button
          label={t('listing.sendRequest')}
          onPress={() =>
            session
              ? router.push({ pathname: '/request/[listingId]', params: { listingId: item.id } })
              : router.push('/sign-in')
          }
        />
        {session && trusted && (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: Spacing.four }}>
            <Button
              label={t('listing.report')}
              variant="danger"
              onPress={() => router.push({ pathname: '/report', params: { listingId: item.id } })}
            />
            <Button label={t('listing.block')} variant="danger" onPress={onBlock} />
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
