import { createClient } from '@supabase/supabase-js';

import type { RpcClient } from './rpc';
import type { AuthClient } from './supabaseAuthGateway';
import type { SignedUrlClient } from './supabasePhotoGateway';

export interface SupabasePorts {
  readonly rpc: RpcClient;
  readonly auth: AuthClient;
  readonly storage: SignedUrlClient;
}

export function createSupabasePorts(url: string | undefined, anonKey: string | undefined): SupabasePorts {
  if (!url || !anonKey) {
    throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see admin/.env.example).');
  }
  const client = createClient(url, anonKey, {
    auth: {
      // The session lives only as long as the browser tab; closing it signs the moderator out.
      storage: window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  const { auth } = client;
  return {
    rpc: { rpc: (fn, args) => client.rpc(fn, args) },
    storage: { createSignedUrl: (bucket, path, seconds) => client.storage.from(bucket).createSignedUrl(path, seconds) },
    auth: {
      getSession: () => auth.getSession(),
      signInWithOtp: (credentials) => auth.signInWithOtp(credentials),
      verifyOtp: (params) => auth.verifyOtp(params),
      signOut: () => auth.signOut(),
      mfa: {
        listFactors: () => auth.mfa.listFactors(),
        enroll: async (params) => {
          const { data, error } = await auth.mfa.enroll(params);
          return { data: data ? { id: data.id, totp: data.totp } : null, error };
        },
        challengeAndVerify: (params) => auth.mfa.challengeAndVerify(params),
      },
    },
  };
}
