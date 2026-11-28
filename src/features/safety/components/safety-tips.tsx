import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { SAFETY_TIP_KEYS } from '../domain/safety';

/** The safety section: short tips for meeting someone from the app. */
export function SafetyTips() {
  const { t } = useTranslation();
  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        <ThemedText themeColor="textSecondary">{t('safety.intro')}</ThemedText>
        {SAFETY_TIP_KEYS.map((key) => (
          <Card key={key}>
            <View style={{ gap: Spacing.one }}>
              <ThemedText type="smallBold">{t(`safety.tips.${key}.title`)}</ThemedText>
              <ThemedText type="small">{t(`safety.tips.${key}.body`)}</ThemedText>
            </View>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
