// Shared test setup: environment, i18n in English, and a light expo-router mock.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

jest.mock('expo-router', () => require('./expo-router-mock'));
jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));

beforeAll(async () => {
  const i18n = require('@/i18n').default;
  await i18n.changeLanguage('en');
});

// The Sentry SDK ships ES modules and native code; tests only check what the app passes to it.
jest.mock('@sentry/react-native', () => ({ init: jest.fn() }));

// Paid mode comes from the server; screens get it from a switch (test/paid-mode-mock.ts).
jest.mock('@/features/credits/use-paid-mode', () => require('./paid-mode-mock'));
beforeEach(() => {
  require('./paid-mode-mock').mockPaidMode.paid = true;
});
