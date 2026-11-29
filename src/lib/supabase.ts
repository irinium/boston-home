import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { secureStorage } from '@/lib/secure-storage';
import { installWebCrypto } from '@/lib/web-crypto';

// Before the client exists: PKCE needs a real random source and SHA-256 (see web-crypto.ts).
installWebCrypto();

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (see .env.example).');
}

export const supabase = createClient(url, anonKey, {
  auth: {
    storage: Platform.OS === 'web' ? undefined : secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // Google sign-in returns a one-time code to the app's deep link (see features/auth).
    flowType: 'pkce',
  },
});
