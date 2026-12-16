import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { LANGUAGE_NAMES, LANGUAGES, isLanguage, type Language } from './domain';
import { saveLanguage } from './storage';

/**
 * The app's language. The texts switch at once; the choice is kept for the next launch.
 * `card` is the titled card of the account screen; `inline` is the bare chip row a guest sees on
 * the welcome screen, where no account screen exists yet (B53).
 */
export function LanguagePicker({
  save = saveLanguage,
  variant = 'card',
}: {
  save?: (language: Language) => Promise<void>;
  variant?: 'card' | 'inline';
}) {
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

  const chips = (
    <View
      accessibilityLabel={t('language.title')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
      {LANGUAGES.map((l) => (
        <Chip key={l} label={LANGUAGE_NAMES[l]} selected={current === l} onPress={() => choose(l)} />
      ))}
    </View>
  );
  const error = failed ? <ThemedText themeColor="danger">{t('language.saveFailed')}</ThemedText> : null;

  if (variant === 'inline') {
    return (
      <View testID="language-inline" style={{ gap: Spacing.one }}>
        {chips}
        {error}
      </View>
    );
  }
  return (
    <Card>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {t('language.title')}
      </ThemedText>
      {chips}
      {error}
    </Card>
  );
}
