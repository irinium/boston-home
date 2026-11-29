import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Field, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { CaptchaWidget } from '@/features/auth/captcha-widget';
import { DevPasswordSignIn } from '@/features/auth/dev-password-sign-in';
import { captchaConfig } from '@/features/auth/domain/captcha';
import { authErrorCode, CODE_LENGTH } from '@/features/auth/domain/email-code';
import { useEmailCode } from '@/features/auth/use-email-code';
import { LegalLinks } from '@/features/legal/components/legal-links';
import { useAuth } from '@/providers/auth';

/**
 * Email codes are offered only in builds with a CAPTCHA site key, and Supabase Auth must have
 * CAPTCHA protection on with the same provider (docs/sign-in.md). Expo inlines each
 * EXPO_PUBLIC_ variable only where it is read by name, so they are listed one by one.
 */
const readCaptchaConfig = () =>
  captchaConfig({
    provider: process.env.EXPO_PUBLIC_CAPTCHA_PROVIDER,
    siteKey: process.env.EXPO_PUBLIC_CAPTCHA_SITE_KEY,
    origin: process.env.EXPO_PUBLIC_CAPTCHA_ORIGIN,
  });

export default function SignInScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { signInWithApple, signInWithGoogle, sendEmailCode, verifyEmailCode } = useAuth();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [error, setError] = useState(false);
  const form = useEmailCode({ send: sendEmailCode, verify: verifyEmailCode });
  const [captcha] = useState(readCaptchaConfig);
  const [captchaBroken, setCaptchaBroken] = useState(false);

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

  // Shown whenever a code may be requested; a new round (key) after each send, since a token is used once.
  const captchaWidget =
    captcha !== null && form.resendIn === 0 ? (
      <CaptchaWidget
        key={form.captchaRound}
        config={captcha}
        language={i18n.language}
        onToken={(token) => {
          setCaptchaBroken(false);
          form.setCaptchaToken(token);
        }}
        onError={() => setCaptchaBroken(true)}
      />
    ) : null;

  const onVerify = async () => {
    if (await form.verifyCode()) done();
  };

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, flexGrow: 1, justifyContent: 'center' }}>
        <ThemedText type="subtitle">{t('app.name')}</ThemedText>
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

        {captcha !== null && (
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
                {captchaWidget}
                <Button
                  label={form.resendIn > 0 ? t('signIn.resendIn', { n: form.resendIn }) : t('signIn.sendCode')}
                  onPress={form.sendCode}
                  disabled={!form.canSend || form.email.trim() === ''}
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
                {captchaWidget}
                <Button
                  label={form.resendIn > 0 ? t('signIn.resendIn', { n: form.resendIn }) : t('signIn.resend')}
                  variant="secondary"
                  onPress={form.sendCode}
                  disabled={!form.canSend}
                />
                <Button label={t('signIn.changeEmail')} variant="secondary" onPress={form.changeEmail} />
              </>
            )}
            {captchaBroken && <ThemedText themeColor="danger">{t('signIn.captchaUnavailable')}</ThemedText>}
            {form.error && <ThemedText themeColor="danger">{t(`signIn.errors.${form.error}`)}</ThemedText>}
          </View>
        )}

        <DevPasswordSignIn onSignedIn={done} />

        <LegalLinks notice={t('legal.signInNotice')} withSupport />
      </ScrollView>
    </Screen>
  );
}
