import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { supportEmail, supportMailUrl } from './support';

/** Help and support: what to do when she feels unsafe, where account tools live, and how to write to us. */
export function SupportScreen({ email = supportEmail() }: { email?: string | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [mailFailed, setMailFailed] = useState(false);

  const write = async () => {
    if (!email) return;
    const body = t('support.mailBody', { version: Constants.expoConfig?.version ?? '—', platform: Platform.OS });
    try {
      await Linking.openURL(supportMailUrl(email, t('support.mailSubject'), body));
      setMailFailed(false);
    } catch {
      // No mail app: the address stays on screen to copy.
      setMailFailed(true);
    }
  };

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        <ThemedText themeColor="textSecondary">{t('support.intro')}</ThemedText>
        <Card>
          <View style={{ gap: Spacing.one }}>
            <ThemedText type="smallBold">{t('support.unsafeTitle')}</ThemedText>
            <ThemedText type="small">{t('support.unsafeBody')}</ThemedText>
          </View>
          <Button label={t('safety.open')} variant="secondary" onPress={() => router.push('/safety')} />
        </Card>
        <Card>
          <View style={{ gap: Spacing.one }}>
            <ThemedText type="smallBold">{t('support.accountTitle')}</ThemedText>
            <ThemedText type="small">{t('support.accountBody')}</ThemedText>
          </View>
        </Card>
        <Card>
          <ThemedText type="smallBold">{t('support.writeTitle')}</ThemedText>
          {email ? (
            <>
              <ThemedText selectable>{email}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('support.writeHint')}
              </ThemedText>
              <Button label={t('support.write')} onPress={write} />
              {mailFailed && (
                <ThemedText type="small" themeColor="danger">
                  {t('support.noMailApp', { email })}
                </ThemedText>
              )}
            </>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              {t('support.notConfigured')}
            </ThemedText>
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}
