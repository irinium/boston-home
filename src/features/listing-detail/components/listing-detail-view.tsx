import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { ConditionsList } from '@/components/conditions-list';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { MetInVideoBadge } from '@/features/after-meeting';
import { ageBandLabel } from '@/lib/format';
import type { ListingSummary } from '@/lib/types';

/**
 * What the listing page shows, without loading or actions: photos (trusted viewers) or the
 * sign-in note, the facts, conditions and texts. The listing screen and the editor's preview
 * both render it; each adds its own buttons below.
 */
export function ListingDetailView({
  item,
  photos,
  trusted,
  rateLimited = false,
}: {
  item: ListingSummary;
  /** Signed photo URLs; shown only to trusted viewers. */
  photos: string[];
  trusted: boolean;
  rateLimited?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {trusted && photos.length > 0 ? (
        <ScrollView horizontal contentContainerStyle={{ gap: Spacing.two }}>
          {photos.map((uri) => (
            <Image key={uri} source={{ uri }} style={{ width: 260, height: 320, borderRadius: Radius.medium }} />
          ))}
        </ScrollView>
      ) : !trusted && item.photo_count > 0 ? (
        <Card style={{ height: 160, alignItems: 'center', justifyContent: 'center' }}>
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {t('showcase.guestBanner')}
          </ThemedText>
        </Card>
      ) : null}
      {rateLimited && (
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
        <View style={{ gap: Spacing.one }}>
          <ThemedText type="smallBold">{t('listing.about')}</ThemedText>
          <ThemedText>{item.about}</ThemedText>
        </View>
      )}
      {item.looking_for.length > 0 && (
        <View style={{ gap: Spacing.one }}>
          <ThemedText type="smallBold">{t('listing.lookingFor')}</ThemedText>
          <ThemedText>{item.looking_for}</ThemedText>
        </View>
      )}
    </>
  );
}
