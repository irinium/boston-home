import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Field, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { addCodes, MAX_HIDDEN_COUNTRIES, parseCountryCodes, removeCode } from '@/features/country-hiding/domain/countries';
import { useHiddenCountries } from '@/features/country-hiding/use-hidden-countries';
import { useAuth } from '@/providers/auth';

export default function HideCountriesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const { state, codes, setCodes, dirty, saving, saveError, justSaved, save, retry } = useHiddenCountries(
    session?.user.id ?? '',
  );
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState<string[]>([]);

  const add = () => {
    const parsed = parseCountryCodes(text);
    setInvalid(parsed.invalid);
    setCodes(addCodes(codes, parsed.codes));
    setText(parsed.invalid.join(', '));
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
      {state.kind === 'no_listing' && (
        <Card style={{ gap: Spacing.three }}>
          <ThemedText>{t('hideCountries.noListing')}</ThemedText>
          <Button label={t('account.myListing')} onPress={() => router.push('/editor')} />
        </Card>
      )}
      {state.kind === 'ready' && (
        <ScrollView contentContainerStyle={{ gap: Spacing.four }}>
          <ThemedText themeColor="textSecondary">{t('hideCountries.intro')}</ThemedText>
          <Card>
            <ThemedText type="small">{t('hideCountries.howItWorks')}</ThemedText>
          </Card>

          {!codes.includes(state.saved.ownCountry) && (
            <Button
              label={t('hideCountries.addMine', { code: state.saved.ownCountry })}
              variant="secondary"
              onPress={() => setCodes(addCodes(codes, [state.saved.ownCountry]))}
            />
          )}

          <View style={{ gap: Spacing.two }}>
            <Field
              label={t('hideCountries.field')}
              value={text}
              onChangeText={setText}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="RU, BY"
            />
            {invalid.length > 0 && (
              <ThemedText type="small">{t('hideCountries.invalid', { codes: invalid.join(', ') })}</ThemedText>
            )}
            <Button
              label={t('hideCountries.add')}
              variant="secondary"
              onPress={add}
              disabled={text.trim() === '' || codes.length >= MAX_HIDDEN_COUNTRIES}
            />
          </View>

          <View style={{ gap: Spacing.two }}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              {codes.length > 0 ? t('hideCountries.hiddenIn') : t('hideCountries.none')}
            </ThemedText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              {codes.map((code) => (
                <Chip key={code} label={`${code} ×`} selected onPress={() => setCodes(removeCode(codes, code))} />
              ))}
            </View>
          </View>

          {saveError && <ThemedText>{t('common.error')}</ThemedText>}
          {justSaved && (
            <ThemedText type="small" themeColor="textSecondary">
              {t('hideCountries.saved')}
            </ThemedText>
          )}
          <Button label={t('common.save')} onPress={save} disabled={!dirty || saving} />
        </ScrollView>
      )}
    </Screen>
  );
}
