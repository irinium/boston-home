import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ThemedText } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { filterStore } from '@/lib/filter-store';
import { useAuth } from '@/providers/auth';

/**
 * What the list shows when it has nothing (B60). The app is new, so an empty list says so honestly
 * and invites her to be one of the first, instead of looking abandoned; no example or fake listings.
 */
export function EmptyListings({ filtered }: { filtered: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { session, account } = useAuth();

  if (filtered) {
    return (
      <Card style={{ gap: Spacing.three }}>
        <ThemedText>{t('earlyDays.filteredBody')}</ThemedText>
        <Button label={t('earlyDays.clearFilters')} variant="secondary" onPress={() => filterStore.set({})} />
      </Card>
    );
  }

  const canCreate = !session || !account?.has_listing;
  return (
    <Card style={{ gap: Spacing.three }}>
      <ThemedText type="subtitle">{t('earlyDays.title')}</ThemedText>
      <ThemedText themeColor="textSecondary">{t('earlyDays.body')}</ThemedText>
      {canCreate && (
        <Button label={t('earlyDays.create')} onPress={() => router.push(session ? '/editor' : '/sign-in')} />
      )}
    </Card>
  );
}
