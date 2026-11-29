import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { Toggle } from '@/components/choices';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { LegalLinks } from '@/features/legal/components/legal-links';

import { acceptCommunityRules } from '../api';
import { canSubmit, COMMUNITY_RULES_VERSION, RULE_KEYS } from '../domain/rules';

/** The sign-up gate: the rules, two unticked confirmations and links to the Terms and Privacy Policy. */
export function RulesForm({ outdated, onAccepted }: { outdated: boolean; onAccepted: () => void }) {
  const { t } = useTranslation();
  const [adult, setAdult] = useState(false);
  const [rules, setRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'outdated' | 'failed' | null>(outdated ? 'outdated' : null);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await acceptCommunityRules(COMMUNITY_RULES_VERSION, adult);
      onAccepted();
    } catch (e) {
      setError((e as Error).message.includes('rules_outdated') ? 'outdated' : 'failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        <ThemedText themeColor="textSecondary">{t('rules.intro')}</ThemedText>
        <Card>
          {RULE_KEYS.map((key) => (
            <View key={key} style={{ gap: Spacing.one }}>
              <ThemedText type="smallBold">{t(`rules.items.${key}.title`)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t(`rules.items.${key}.body`)}
              </ThemedText>
            </View>
          ))}
        </Card>
        <Toggle label={t('rules.confirmAdult')} value={adult} onChange={setAdult} />
        <Toggle label={t('rules.confirmRules')} value={rules} onChange={setRules} />
        <LegalLinks />
        <Button label={t('rules.accept')} onPress={accept} disabled={busy || outdated || !canSubmit(adult, rules)} />
        {error && (
          <ThemedText type="small" themeColor="danger">
            {t(error === 'outdated' ? 'rules.updateApp' : 'common.error')}
          </ThemedText>
        )}
      </ScrollView>
    </Screen>
  );
}
