import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { DISTANCE_OPTIONS, isRestricted } from '@/features/request-controls/domain/settings';
import { useRequestSettings } from '@/features/request-controls/use-request-settings';
import { useAuth } from '@/providers/auth';

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      <View style={{ flex: 1, gap: Spacing.one }}>
        <ThemedText>{label}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

export default function RequestSettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const { state, draft, setDraft, dirty, saving, saveError, justSaved, save, retry } = useRequestSettings(session?.user.id ?? '');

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
          <ThemedText>{t('requestControls.noListing')}</ThemedText>
          <Button label={t('account.myListing')} onPress={() => router.push('/editor')} />
        </Card>
      )}
      {state.kind === 'ready' && draft && (
        <ScrollView contentContainerStyle={{ gap: Spacing.four }}>
          <ThemedText themeColor="textSecondary">{t('requestControls.intro')}</ThemedText>
          <Toggle
            label={t('requestControls.verifiedOnly')}
            hint={t('requestControls.verifiedOnlyHint')}
            value={draft.verifiedOnly}
            onChange={(verifiedOnly) => setDraft({ ...draft, verifiedOnly })}
          />
          <Toggle
            label={t('requestControls.metOnly')}
            hint={t('requestControls.metOnlyHint')}
            value={draft.metOnly}
            onChange={(metOnly) => setDraft({ ...draft, metOnly })}
          />
          <View style={{ gap: Spacing.two }}>
            <ThemedText>{t('requestControls.distance')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('requestControls.distanceHint')}
            </ThemedText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <Chip
                label={t('requestControls.anywhere')}
                selected={draft.maxKm === null}
                onPress={() => setDraft({ ...draft, maxKm: null })}
              />
              {DISTANCE_OPTIONS.map((km) => (
                <Chip
                  key={km}
                  label={t('requestControls.withinKm', { km })}
                  selected={draft.maxKm === km}
                  onPress={() => setDraft({ ...draft, maxKm: km })}
                />
              ))}
            </View>
          </View>
          {isRestricted(draft) && (
            <Card>
              <ThemedText type="small">{t('requestControls.hiddenNote')}</ThemedText>
            </Card>
          )}
          {saveError && <ThemedText>{t('common.error')}</ThemedText>}
          {justSaved && (
            <ThemedText type="small" themeColor="textSecondary">
              {t('requestControls.saved')}
            </ThemedText>
          )}
          <Button label={t('common.save')} onPress={save} disabled={!dirty || saving} />
        </ScrollView>
      )}
    </Screen>
  );
}
