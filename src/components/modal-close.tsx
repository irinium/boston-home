import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';

import { ThemedText } from '@/components/themed-text';

/** Header button that closes a sheet: iOS shows no back button on a modal, and swiping down is easy to miss. */
export function ModalClose() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={12}>
      <ThemedText type="linkPrimary">{t('common.close')}</ThemedText>
    </Pressable>
  );
}
