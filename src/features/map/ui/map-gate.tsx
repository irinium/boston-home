import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { MapAccess } from '@/features/map/domain/access';

type GateAccess = Exclude<MapAccess, 'allowed'>;

/** Shown instead of the map: no map in this build, guests, a loading account, untrusted accounts. */
export function MapGate({ access, refreshAccount }: { access: GateAccess; refreshAccount: () => Promise<void> }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  const retry = () => {
    setFailed(false);
    refreshAccount().catch(() => setFailed(true));
  };

  return (
    <Screen>
      <Card>
        <View style={{ gap: Spacing.three }}>
          {access === 'unavailable' && <ThemedText>{t('map.unavailable')}</ThemedText>}
          {access === 'signed_out' && (
            <>
              <ThemedText>{t('map.guestPrompt')}</ThemedText>
              <Button label={t('common.signIn')} onPress={() => router.push('/sign-in')} />
            </>
          )}
          {access === 'account_loading' && (
            <>
              {failed ? <ThemedText>{t('common.error')}</ThemedText> : <ActivityIndicator testID="account-loading" />}
              <Button label={t('common.retry')} variant="secondary" onPress={retry} />
            </>
          )}
          {access === 'not_trusted' && (
            <>
              <ThemedText>{t('map.notTrustedPrompt')}</ThemedText>
              <Button label={t('map.openAccount')} onPress={() => router.push('/account')} />
            </>
          )}
        </View>
      </Card>
    </Screen>
  );
}
