import '@/i18n';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { usePushRegistration } from '@/features/notifications';
import { useExportCleanup } from '@/features/legal/deliver';
import { useActivityHeartbeat } from '@/features/retention/use-activity-heartbeat';
import { useEmailLocale } from '@/features/emails';
import { useRulesPrompt } from '@/features/rules/use-rules-prompt';
import { startCrashReports } from '@/lib/monitoring';
import { AuthProvider, useAuth } from '@/providers/auth';

// Before the first render, so a crash while starting up is reported too.
startCrashReports();

function RootStack() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const signedIn = session !== null;
  usePushRegistration(session?.user.id);
  useExportCleanup(signedIn);
  useActivityHeartbeat(session?.user.id ?? null);
  useEmailLocale(session?.user.id);
  useRulesPrompt(signedIn);

  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ title: t('showcase.title') }} />
      <Stack.Screen name="listing/[id]" options={{ title: '' }} />
      <Stack.Screen name="filters" options={{ title: t('filters.title'), presentation: 'modal' }} />
      <Stack.Screen name="safety" options={{ title: t('safety.title') }} />

      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" options={{ title: t('auth.title'), presentation: 'modal' }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="request/[listingId]" options={{ title: t('request.title'), presentation: 'modal' }} />
        <Stack.Screen name="report" options={{ title: t('report.title'), presentation: 'modal' }} />
        <Stack.Screen name="inbox" options={{ title: t('inbox.title') }} />
        <Stack.Screen name="account" options={{ title: t('account.title') }} />
        <Stack.Screen name="editor" options={{ title: t('editor.title') }} />
        <Stack.Screen name="availability" options={{ title: t('availability.title') }} />
        <Stack.Screen name="credits" options={{ title: t('credits.title') }} />
        <Stack.Screen name="request-settings" options={{ title: t('requestControls.title') }} />
        <Stack.Screen name="rules" options={{ title: t('rules.title'), presentation: 'modal' }} />
        <Stack.Screen name="book/[requestId]" options={{ title: t('meetings.title'), presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.accent, background: colors.background, card: colors.background, text: colors.text, border: colors.border },
  };

  return (
    <ThemeProvider value={theme}>
      <AuthProvider>
        <RootStack />
      </AuthProvider>
    </ThemeProvider>
  );
}
