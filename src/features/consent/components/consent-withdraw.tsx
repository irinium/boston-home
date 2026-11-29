import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';

import { useListingConsent } from '../use-listing-consent';

/** Account screen: shows the consent in force and lets her withdraw it (pausing the listing). */
export function ConsentWithdraw({ onWithdrawn }: { onWithdrawn?: () => void }) {
  const { t, i18n } = useTranslation();
  const { status, withdraw } = useListingConsent();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');

  if (state === 'done') {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        {t('consent.withdrawn')}
      </ThemedText>
    );
  }
  if (!status?.given || !status.given_at) return null;

  const confirm = () =>
    Alert.alert(t('consent.withdrawTitle'), t('consent.withdrawWarning'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('consent.withdraw'),
        style: 'destructive',
        onPress: async () => {
          setState('busy');
          try {
            await withdraw();
            setState('done');
            onWithdrawn?.();
          } catch {
            setState('failed');
          }
        },
      },
    ]);

  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        {t('consent.given', { date: new Date(status.given_at).toLocaleDateString(i18n.language) })}
      </ThemedText>
      <Button label={t('consent.withdraw')} variant="secondary" onPress={confirm} disabled={state === 'busy'} />
      {state === 'failed' && (
        <ThemedText type="small" themeColor="danger">
          {t('common.error')}
        </ThemedText>
      )}
    </>
  );
}
