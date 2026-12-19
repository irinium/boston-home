import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { ListingCover } from '@/components/listing-cover';
import { Tag } from '@/components/tag';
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
    item.age_band && { icon: '👤', label: ageBandLabel(item.age_band) },
    item.has_children
      ? { icon: '👶', label: `${t('listing.children.yes')} (${item.children_count})` }
      : { icon: '🌿', label: t('listing.children.no') },
    item.distance_band && { icon: '📍', label: t(`listing.distance.${item.distance_band}`) },
    item.match_percent != null && { icon: '✨', label: t('bestMatch.percent', { percent: item.match_percent }) },
  ].filter((f): f is { icon: string; label: string } => !!f && !!f.label);

  return (
    <Card>
      <ListingCover photoCount={item.photo_count} />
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
          <Tag key={f.label} icon={f.icon} label={f.label} />
        ))}
      </View>
    </Card>
  );
}
