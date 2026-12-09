import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, View } from 'react-native';

import { ConditionsList } from '@/components/conditions-list';
import { ListingCover } from '@/components/listing-cover';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { MetInVideoBadge } from '@/features/after-meeting';
import { useTheme } from '@/hooks/use-theme';
import { supabaseListingActions } from '@/features/listing-detail/api';
import { useListingDetail } from '@/features/listing-detail/use-listing-detail';
import { signedPhotoUrls } from '@/lib/api';
import { ageBandLabel } from '@/lib/format';
import { listingCache } from '@/lib/listing-cache';
import { useAuth } from '@/providers/auth';

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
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
        {trusted && photos.length > 0 ? (
          <ScrollView horizontal contentContainerStyle={{ gap: Spacing.two }}>
            {photos.map((uri) => (
              <Image key={uri} source={{ uri }} style={{ width: 260, height: 320, borderRadius: Radius.medium }} />
            ))}
          </ScrollView>
        ) : (
          <View style={{ gap: Spacing.two }}>
            <ListingCover photoCount={item.photo_count} height={200} />
            {!trusted && item.photo_count > 0 && (
              <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                {t('showcase.guestBanner')}
              </ThemedText>
            )}
          </View>
        )}
        {detailState.kind === 'rate_limited' && (
          <ThemedText type="small" themeColor="textSecondary">
            {t('listingDetail.rateLimited')}
          </ThemedText>
        )}

        <View style={{ gap: Spacing.one }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            {[ageBandLabel(item.age_band), item.distance_band && t(`listing.distance.${item.distance_band}`)]
              .filter(Boolean)
              .join(' · ')}
          </ThemedText>
          <ThemedText type="heading">{item.title}</ThemedText>
          <MetInVideoBadge visible={item.met_in_video} />
        </View>

        <Card>
          <ThemedText type="small" themeColor="textSecondary">{t('listing.liveNow')}</ThemedText>
          <ThemedText>{item.city}, {item.country_code}</ThemedText>
          {item.target_city && (
            <>
              <ThemedText type="small" themeColor="textSecondary">{t('listing.liveTogether')}</ThemedText>
              <ThemedText>{item.target_city}, {item.target_country_code}</ThemedText>
            </>
          )}
          <ThemedText>
            {item.has_children ? `${t('listing.children.yes')} (${item.children_count})` : t('listing.children.no')}
          </ThemedText>
        </Card>

        <ConditionsList item={item} />

        {item.about.length > 0 && (
          <Card style={{ backgroundColor: theme.accentSoft, borderColor: theme.accentSoft }}>
            <ThemedText type="smallBold" themeColor="accentText">{t('listing.about')}</ThemedText>
            <ThemedText>{item.about}</ThemedText>
          </Card>
        )}
        {item.looking_for.length > 0 && (
          <Card>
            <ThemedText type="smallBold" themeColor="accentText">{t('listing.lookingFor')}</ThemedText>
            <ThemedText>{item.looking_for}</ThemedText>
          </Card>
        )}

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
