import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Field, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { authErrorCode, CODE_LENGTH } from '@/features/auth/domain/email-code';
import { useEmailCode } from '@/features/auth/use-email-code';
import { LegalLinks } from '@/features/legal/components/legal-links';
import { useAuth } from '@/providers/auth';

/**
 * Email codes stay off until sign-in is protected by CAPTCHA (T28): set EXPO_PUBLIC_EMAIL_SIGN_IN=true
 * only in builds that talk to a project with CAPTCHA on. Keep the Email provider off in that
 * project as well, since the flag only hides the form.
 */
const emailSignInEnabled = () => process.env.EXPO_PUBLIC_EMAIL_SIGN_IN === 'true';

export default function SignInScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { signInWithApple, signInWithGoogle, sendEmailCode, verifyEmailCode } = useAuth();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [error, setError] = useState(false);
  const form = useEmailCode({ send: sendEmailCode, verify: verifyEmailCode });

  useEffect(() => {
    AppleAuthentication.isAvailableAsync().then(setAppleAvailable);
  }, []);

  const done = () => {
    if (router.canGoBack()) router.back();
  };

  const onApple = async () => {
    setError(false);
    try {
      await signInWithApple();
      done();
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED') setError(true);
    }
  };

  const onGoogle = async () => {
    setError(false);
    try {
      await signInWithGoogle();
      done();
    } catch (e) {
      if (authErrorCode(e) !== 'cancelled') setError(true);
    }
  };

  const onVerify = async () => {
    if (await form.verifyCode()) done();
  };

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, flexGrow: 1, justifyContent: 'center' }}>
        <ThemedText type="subtitle">{t('appName')}</ThemedText>
        <ThemedText themeColor="textSecondary">{t('auth.why')}</ThemedText>

        {appleAvailable && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={24}
            style={{ width: '100%', height: 50 }}
            onPress={onApple}
          />
        )}
        <Button label={t('signIn.google')} variant="secondary" onPress={onGoogle} />
        {error && <ThemedText themeColor="danger">{t('common.error')}</ThemedText>}

        {emailSignInEnabled() && (
          <View style={{ gap: Spacing.two }}>
            <ThemedText type="smallBold">{t('signIn.emailTitle')}</ThemedText>
            {form.sentTo === null ? (
              <>
                <Field
                  label={t('signIn.email')}
                  value={form.email}
                  onChangeText={form.setEmail}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  inputMode="email"
                  maxLength={254}
                />
                <Button
                  label={form.resendIn > 0 ? t('signIn.resendIn', { n: form.resendIn }) : t('signIn.sendCode')}
                  onPress={form.sendCode}
                  disabled={form.busy || form.email.trim() === '' || form.resendIn > 0}
                />
              </>
            ) : (
              <>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('signIn.codeSent', { email: form.sentTo })}
                </ThemedText>
                <Field
                  label={t('signIn.code')}
                  value={form.code}
                  onChangeText={form.setCode}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  maxLength={CODE_LENGTH}
                />
                <Button label={t('signIn.verify')} onPress={onVerify} disabled={!form.canVerify} />
                <Button
                  label={form.resendIn > 0 ? t('signIn.resendIn', { n: form.resendIn }) : t('signIn.resend')}
                  variant="secondary"
                  onPress={form.sendCode}
                  disabled={form.busy || form.resendIn > 0}
                />
                <Button label={t('signIn.changeEmail')} variant="secondary" onPress={form.changeEmail} />
              </>
            )}
            {form.error && <ThemedText themeColor="danger">{t(`signIn.errors.${form.error}`)}</ThemedText>}
          </View>
        )}

        <LegalLinks notice={t('legal.signInNotice')} />
      </ScrollView>
    </Screen>
  );
}
