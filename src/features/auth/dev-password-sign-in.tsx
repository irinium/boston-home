import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { devPasswordSignInEnabled } from './domain/dev-sign-in';
import { signInWithPassword } from './supabase-auth';

/** Expo inlines each EXPO_PUBLIC_ variable only where it is read by name. */
const readEnabled = () =>
  devPasswordSignInEnabled({
    isDev: __DEV__,
    flag: process.env.EXPO_PUBLIC_DEV_PASSWORD_SIGN_IN,
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  });

/** Email and password sign-in for the local test accounts; renders nothing outside local development. */
export function DevPasswordSignIn({ onSignedIn, enabled = readEnabled() }: { onSignedIn: () => void; enabled?: boolean }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!enabled) return null;

  const submit = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await signInWithPassword(email, password);
      onSignedIn();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: Spacing.two }}>
      <ThemedText type="smallBold">{t('devSignIn.title')}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {t('devSignIn.hint')}
      </ThemedText>
      <Field
        label={t('devSignIn.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        inputMode="email"
      />
      <Field label={t('devSignIn.password')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
      <Button label={t('devSignIn.signIn')} onPress={submit} disabled={busy || email.trim() === '' || password === ''} />
      {failed && <ThemedText themeColor="danger">{t('devSignIn.failed')}</ThemedText>}
    </View>
  );
}
