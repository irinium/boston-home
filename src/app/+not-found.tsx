import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';

/** Shown for an unknown address instead of Expo Router's developer page (no sitemap link). */
export default function NotFoundScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Screen>
      <Stack.Screen options={{ title: t('notFound.title') }} />
      <View style={{ gap: Spacing.three }}>
        <ThemedText themeColor="textSecondary">{t('notFound.body')}</ThemedText>
        <Button label={t('notFound.back')} onPress={() => router.replace('/')} />
      </View>
    </Screen>
  );
}
