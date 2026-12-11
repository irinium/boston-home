import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { readSavedLanguage, saveLanguage } from './storage';

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(), setItemAsync: jest.fn() }));
const getItem = SecureStore.getItem as jest.Mock;
const setItemAsync = SecureStore.setItemAsync as jest.Mock;

const os = Platform.OS;
afterEach(() => {
  Platform.OS = os;
  jest.clearAllMocks();
});

describe('on a phone', () => {
  it('reads and saves the choice in the keychain', async () => {
    getItem.mockReturnValue('uk');
    expect(readSavedLanguage()).toBe('uk');
    expect(getItem).toHaveBeenCalledWith('app.language');
    await saveLanguage('en');
    expect(setItemAsync).toHaveBeenCalledWith('app.language', 'en');
  });

  it('treats a failing keychain as no choice', () => {
    getItem.mockImplementation(() => {
      throw new Error('locked');
    });
    expect(readSavedLanguage()).toBeNull();
  });
});

describe('on the web', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    Platform.OS = 'web';
    data.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) },
    });
  });

  it('uses localStorage', async () => {
    expect(readSavedLanguage()).toBeNull();
    await saveLanguage('uk');
    expect(readSavedLanguage()).toBe('uk');
    expect(setItemAsync).not.toHaveBeenCalled();
  });
});
