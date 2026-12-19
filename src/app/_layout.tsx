import '@/i18n';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { ModalClose } from '@/components/modal-close';
import { Colors } from '@/constants/theme';
import { useAppFonts } from '@/hooks/use-app-fonts';
import { startCrashReports } from '@/lib/monitoring';
import { AuthProvider, useAuth } from '@/providers/auth';
import { routes, type Access } from '@/shell/routes';
import { sessionEffects } from '@/shell/session-effects';

// Before the first render, so a crash while starting up is reported too.
startCrashReports();
// Keep the splash screen until the fonts are in, so text never jumps from the system font.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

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
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: 'minimal',
          // On iOS 26 a header with no background of its own becomes the translucent Liquid Glass
          // bar, and the screen content slides under it (the filters, the inbox tabs and the first
          // field of every form were hidden). An opaque header in the page colour keeps every
          // screen below it, as on older iOS versions.
          headerTransparent: false,
        }}>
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
  const fontsReady = useAppFonts();
  useEffect(() => {
    if (fontsReady) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsReady]);
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.accentText, background: colors.background, card: colors.background, text: colors.text, border: colors.border },
  };

  if (!fontsReady) return null;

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
