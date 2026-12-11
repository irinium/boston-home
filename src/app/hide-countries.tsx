import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, FormScroll, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { countryName, CountryField } from '@/features/countries';
import { addCodes, MAX_HIDDEN_COUNTRIES, removeCode } from '@/features/country-hiding/domain/countries';
import { useHiddenCountries } from '@/features/country-hiding/use-hidden-countries';
import { useAuth } from '@/providers/auth';

export default function HideCountriesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const { state, codes, setCodes, dirty, saving, saveError, justSaved, save, retry } = useHiddenCountries(
    session?.user.id ?? '',
  );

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
        <FormScroll contentContainerStyle={{ gap: Spacing.four }}>
          <ThemedText themeColor="textSecondary">{t('hideCountries.intro')}</ThemedText>
          <Card>
            <ThemedText type="small">{t('hideCountries.howItWorks')}</ThemedText>
          </Card>

          {!codes.includes(state.saved.ownCountry) && (
            <Button
              label={t('hideCountries.addMine', { country: countryName(state.saved.ownCountry, i18n.language) })}
              variant="secondary"
              onPress={() => setCodes(addCodes(codes, [state.saved.ownCountry]))}
            />
          )}

          {codes.length < MAX_HIDDEN_COUNTRIES && (
            // A picked country goes straight onto the list, and the field empties for the next one.
            <CountryField
              key={codes.length}
              label={t('hideCountries.field')}
              value={null}
              exclude={codes}
              onChange={(code) => code && setCodes(addCodes(codes, [code]))}
            />
          )}

          <View style={{ gap: Spacing.two }}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              {codes.length > 0 ? t('hideCountries.hiddenIn') : t('hideCountries.none')}
            </ThemedText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              {codes.map((code) => (
                <Chip key={code} label={`${countryName(code, i18n.language)} ×`} selected onPress={() => setCodes(removeCode(codes, code))} />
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
        </FormScroll>
      )}
    </Screen>
  );
}
