// Email and password sign-in for local test accounts (supabase/seed.sql, docs/local-stack.md).
// Pure: decides whether the form may be shown. Three locks, all required:
//   1. a development build (__DEV__ is false in every store build),
//   2. EXPO_PUBLIC_DEV_PASSWORD_SIGN_IN=true in the build's env,
//   3. the app talks to a Supabase on this machine or the local network, never a hosted project.

export type DevSignInEnv = {
  isDev: boolean;
  flag?: string;
  supabaseUrl?: string;
};

/** Hosts of a local stack: this machine, the Android emulator's alias for it, or a private LAN address. */
export function isLocalSupabaseUrl(value: string | undefined): boolean {
  let host: string;
  try {
    host = new URL(value ?? '').hostname;
  } catch {
    return false;
  }
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '10.0.2.2') return true;
  if (host.endsWith('.local')) return true;
  const ip = host.split('.').map(Number);
  if (ip.length !== 4 || ip.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = ip;
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function devPasswordSignInEnabled({ isDev, flag, supabaseUrl }: DevSignInEnv): boolean {
  return isDev && flag === 'true' && isLocalSupabaseUrl(supabaseUrl);
}
