import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { Language } from './domain';

const KEY = 'app.language';

/**
 * The language she chose in the app, read synchronously at start-up so the first screen is
 * already in it. Not a secret: the keychain is only the one synchronous store the app already has.
 * Web keeps it in localStorage. Any failure means "not chosen", and the device language is used.
 */
export function readSavedLanguage(): string | null {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItem(KEY);
  } catch {
    return null;
  }
}

export async function saveLanguage(language: Language): Promise<void> {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(KEY, language);
    return;
  }
  await SecureStore.setItemAsync(KEY, language);
}
