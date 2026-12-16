import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { MetInVideoBadge } from '@/features/after-meeting';
import { ageBandLabel } from '@/lib/format';
import type { ListingSummary } from '@/lib/types';

/** A search result as a link to its listing page. */
export function ListingCard({ item }: { item: ListingSummary }) {
  return (
    <Link href={{ pathname: '/listing/[id]', params: { id: item.id } }} asChild>
      <Pressable accessibilityRole="link">
        <ListingCardContent item={item} />
      </Pressable>
    </Link>
  );
}

/** What a search result shows, without the link (the editor's preview shows it read-only). */
export function ListingCardContent({ item }: { item: ListingSummary }) {
  const { t } = useTranslation();
  const facts = [
    ageBandLabel(item.age_band),
    item.has_children ? `${t('listing.children.yes')} (${item.children_count})` : t('listing.children.no'),
    item.distance_band ? t(`listing.distance.${item.distance_band}`) : null,
    item.match_percent != null ? t('bestMatch.percent', { percent: item.match_percent }) : null,
  ].filter(Boolean);

  return (
    <Card>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {item.city}, {item.country_code}
      </ThemedText>
      <ThemedText type="cardTitle">{item.title}</ThemedText>
      <MetInVideoBadge visible={item.met_in_video} />
      <ThemedText numberOfLines={3} themeColor="textSecondary">
        {item.about}
      </ThemedText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        {facts.map((f) => (
          <ThemedText key={f} type="small">
            · {f}
          </ThemedText>
        ))}
      </View>
    </Card>
  );
}
