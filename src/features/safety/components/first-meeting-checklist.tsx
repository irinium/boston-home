import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, ScrollView } from 'react-native';

import { Toggle } from '@/components/choices';
import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { CHECKLIST_KEYS, EMPTY_CHECKLIST, isComplete } from '../domain/safety';

/** A short checklist before the first video meeting with a person; nothing is pre-ticked. */
export function FirstMeetingChecklist({
  visible,
  onContinue,
  onCancel,
}: {
  visible: boolean;
  onContinue: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [checked, setChecked] = useState(EMPTY_CHECKLIST);
  const close = (then: () => void) => {
    setChecked(EMPTY_CHECKLIST);
    then();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => close(onCancel)}>
      <Screen style={{ padding: 0 }}>
        <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
          <ThemedText type="smallBold" accessibilityRole="header">
            {t('safety.checklist.title')}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('safety.checklist.intro')}
          </ThemedText>
          {CHECKLIST_KEYS.map((key) => (
            <Toggle
              key={key}
              label={t(`safety.checklist.items.${key}`)}
              value={checked[key]}
              onChange={(value) => setChecked((c) => ({ ...c, [key]: value }))}
            />
          ))}
          <ThemedText
            type="link"
            accessibilityRole="link"
            onPress={() => close(() => {
              onCancel();
              router.push('/safety');
            })}>
            {t('safety.open')}
          </ThemedText>
          <Button label={t('safety.checklist.continue')} onPress={() => close(onContinue)} disabled={!isComplete(checked)} />
          <Button label={t('common.cancel')} variant="secondary" onPress={() => close(onCancel)} />
        </ScrollView>
      </Screen>
    </Modal>
  );
}
