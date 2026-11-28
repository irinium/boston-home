// Keychain / Keystore adapter for the TokenStore port (see ports.ts).
import { secureStorage } from '@/lib/secure-storage';

import type { TokenStore } from './ports';

const KEY = 'bh.push-token';

export const secureTokenStore: TokenStore = {
  get: () => secureStorage.getItem(KEY),
  set: (token) => secureStorage.setItem(KEY, token),
  clear: () => secureStorage.removeItem(KEY),
};
