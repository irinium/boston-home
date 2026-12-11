import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { LANGUAGE_NAMES, LANGUAGES, isLanguage, type Language } from './domain';
import { saveLanguage } from './storage';

/** The app's language. The texts switch at once; the choice is kept for the next launch. */
export function LanguagePicker({ save = saveLanguage }: { save?: (language: Language) => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const [failed, setFailed] = useState(false);
  const current = isLanguage(i18n.language) ? i18n.language : 'en';

  const choose = async (language: Language) => {
    setFailed(false);
    await i18n.changeLanguage(language);
    try {
      await save(language);
    } catch {
      setFailed(true);
    }
  };

  return (
    <Card>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {t('language.title')}
      </ThemedText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        {LANGUAGES.map((l) => (
          <Chip key={l} label={LANGUAGE_NAMES[l]} selected={current === l} onPress={() => choose(l)} />
        ))}
      </View>
      {failed ? <ThemedText themeColor="danger">{t('language.saveFailed')}</ThemedText> : null}
    </Card>
  );
}
