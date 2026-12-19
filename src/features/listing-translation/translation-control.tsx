import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import type { ListingTranslation } from './use-listing-translation';

/** Under the title: "Show original" / "Show translation", or "Translate" when a language must be downloaded. */
export function TranslationControl({ translation }: { translation: ListingTranslation }) {
  const { t } = useTranslation();
  const { control, showingOriginal } = translation;
  if (control === 'none') return null;
  return (
    <View style={{ gap: Spacing.one, alignItems: 'flex-start' }}>
      {control === 'toggle' && !showingOriginal && (
        <ThemedText type="small" themeColor="textSecondary">
          {t('listingTranslation.translatedOnDevice')}
        </ThemedText>
      )}
      {control === 'toggle' ? (
        <Button
          variant="secondary"
          label={t(showingOriginal ? 'listingTranslation.showTranslation' : 'listingTranslation.showOriginal')}
          onPress={translation.toggle}
        />
      ) : (
        <Button
          variant="secondary"
          label={t(control === 'working' ? 'listingTranslation.translating' : 'listingTranslation.translate')}
          disabled={control === 'working'}
          onPress={translation.request}
        />
      )}
    </View>
  );
}
