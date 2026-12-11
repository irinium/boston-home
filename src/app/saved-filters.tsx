import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Field, FormScroll, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { MAX_NAME_LENGTH, validName } from '@/features/saved-filters/domain/saved-filters';
import type { SavedFilter } from '@/features/saved-filters/ports';
import { useSavedFilters } from '@/features/saved-filters/use-saved-filters';
import { activeFilterCount, filterStore } from '@/lib/filter-store';

export default function SavedFiltersScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { state, full, busy, error, save, remove, retry } = useSavedFilters();
  const [name, setName] = useState('');

  const saveCurrent = async () => {
    if (await save(name, filterStore.get())) setName('');
  };

  const open = (set: SavedFilter) => {
    if (!set.filters) return;
    filterStore.set(set.filters);
    router.dismissTo('/');
  };

  return (
    <Screen>
      {state.kind === 'loading' && <ActivityIndicator testID="loading" />}
      {state.kind === 'failed' && (
        <Card style={{ gap: Spacing.three }}>
          <ThemedText>{t('common.error')}</ThemedText>
          <Button label={t('common.retry')} variant="secondary" onPress={retry} />
        </Card>
      )}
      {state.kind === 'ready' && (
        <FormScroll contentContainerStyle={{ gap: Spacing.four }}>
          <Card style={{ gap: Spacing.two }}>
            <ThemedText type="smallBold">{t('bestMatch.saveCurrent')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('bestMatch.filterCount', { count: activeFilterCount(filterStore.get()) })}
            </ThemedText>
            <Field label={t('bestMatch.name')} value={name} onChangeText={setName} maxLength={MAX_NAME_LENGTH} />
            {(full || error === 'limit') && <ThemedText type="small">{t('bestMatch.full')}</ThemedText>}
            {error === 'failed' && <ThemedText type="small">{t('common.error')}</ThemedText>}
            <Button label={t('common.save')} onPress={saveCurrent} disabled={!validName(name) || busy || full} />
          </Card>

          <View style={{ gap: Spacing.three }}>
            {state.sets.length === 0 && <ThemedText themeColor="textSecondary">{t('bestMatch.none')}</ThemedText>}
            {state.sets.map((set) => (
              <Card key={set.id} style={{ gap: Spacing.two }}>
                <ThemedText type="smallBold">{set.name}</ThemedText>
                {set.filters ? (
                  <Button label={t('bestMatch.open')} onPress={() => open(set)} />
                ) : (
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('bestMatch.outdated')}
                  </ThemedText>
                )}
                <Button label={t('bestMatch.delete')} variant="danger" disabled={busy} onPress={() => remove(set.id)} />
              </Card>
            ))}
          </View>
        </FormScroll>
      )}
    </Screen>
  );
}
