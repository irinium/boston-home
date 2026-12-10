import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { countryName, searchCountries } from './domain';

type Props = {
  label: string;
  /** The chosen country code, or null when none is chosen. */
  value: string | null;
  /** Called with a code when she picks a suggestion, and with null when she clears the text. */
  onChange: (code: string | null) => void;
  /** Codes not to suggest, e.g. countries already on a list. */
  exclude?: readonly string[];
  placeholder?: string;
};

/**
 * A text field for a country: she types part of its name in English or Ukrainian (or its code)
 * and picks it from the suggestions below. Shows the chosen country by name.
 */
export function CountryField({ label, value, onChange, exclude = [], placeholder }: Props) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const [query, setQuery] = useState<string | null>(null);
  const editing = query !== null;
  const shown = editing ? query : value ? countryName(value, i18n.language) : '';
  const suggestions = editing ? searchCountries(query, i18n.language).filter((c) => !exclude.includes(c)) : [];

  const type = (text: string) => {
    setQuery(text);
    if (text.trim() === '' && value !== null) onChange(null);
  };
  const pick = (code: string) => {
    setQuery(null);
    onChange(code);
  };

  return (
    <View style={{ gap: Spacing.one }}>
      <Field
        label={label}
        value={shown}
        onChangeText={type}
        onBlur={() => setQuery((q) => (q !== null && q.trim() === '' ? null : q))}
        autoCorrect={false}
        autoComplete="off"
        placeholder={placeholder ?? t('countries.placeholder')}
      />
      {suggestions.map((code) => (
        <Pressable
          key={code}
          accessibilityRole="button"
          onPress={() => pick(code)}
          style={{
            paddingVertical: Spacing.two,
            paddingHorizontal: Spacing.three,
            borderRadius: 12,
            backgroundColor: theme.backgroundElement,
          }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <ThemedText>{countryName(code, i18n.language)}</ThemedText>
            <ThemedText themeColor="textSecondary">{code}</ThemedText>
          </View>
        </Pressable>
      ))}
      {editing && query.trim() !== '' && suggestions.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          {t('countries.noMatch')}
        </ThemedText>
      )}
    </View>
  );
}
