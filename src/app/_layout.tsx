import '@/i18n';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { ModalClose } from '@/components/modal-close';
import { Colors } from '@/constants/theme';
import { startCrashReports } from '@/lib/monitoring';
import { AuthProvider, useAuth } from '@/providers/auth';
import { routes, type Access } from '@/shell/routes';
import { sessionEffects } from '@/shell/session-effects';

// Before the first render, so a crash while starting up is reported too.
startCrashReports();

function RootStack() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const signedIn = session !== null;
  const userId = session?.user.id ?? null;

  const screens = (access: Access) =>
    routes
      .filter((route) => route.access === access)
      .map((route) => (
        <Stack.Screen
          key={route.name}
          name={route.name}
          options={{
            title: route.title ? t(route.title) : '',
            ...(route.modal && { presentation: 'modal' as const, headerLeft: () => <ModalClose /> }),
          }}
        />
      ));

  return (
    <>
      {sessionEffects.map(({ key, Effect }) => (
        <Effect key={key} userId={userId} />
      ))}
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="index" options={{ title: t('showcase.title') }} />
        {screens('everyone')}
        <Stack.Protected guard={!signedIn}>{screens('guests')}</Stack.Protected>
        <Stack.Protected guard={signedIn}>{screens('members')}</Stack.Protected>
      </Stack>
    </>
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
      <KeyboardProvider>
        <AuthProvider>
          <RootStack />
        </AuthProvider>
      </KeyboardProvider>
    </ThemeProvider>
  );
}
