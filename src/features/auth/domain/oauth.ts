// Sign-in with an OAuth provider (Google) through the system browser and the PKCE flow:
// the app never sees a password or a provider token, only a one-time code it exchanges.

export interface OAuthPorts {
  /** Starts the flow and returns the provider URL to open (supabase.auth.signInWithOAuth). */
  authorizeUrl(redirectTo: string): Promise<string>;
  /** Opens the browser and resolves with the URL it was redirected to, or null when closed. */
  openBrowser(url: string, redirectTo: string): Promise<string | null>;
  /** Exchanges the code for a session (supabase.auth.exchangeCodeForSession). */
  exchangeCode(code: string): Promise<void>;
}

export class AuthFlowError extends Error {
  constructor(readonly code: 'cancelled' | 'failed') {
    super(code);
  }
}

/** Reads the PKCE code, or the provider's error, from the redirect URL (query or fragment). */
export function parseCallback(url: string): { code: string } | { error: string } {
  const params = new URLSearchParams(url.split(/[?#]/).slice(1).join('&'));
  const code = params.get('code');
  if (code) return { code };
  return { error: params.get('error') ?? 'missing_code' };
}

export async function signInWithOAuth(ports: OAuthPorts, redirectTo: string): Promise<void> {
  const url = await ports.authorizeUrl(redirectTo);
  const result = await ports.openBrowser(url, redirectTo);
  if (result === null) throw new AuthFlowError('cancelled');
  const callback = parseCallback(result);
  if ('error' in callback) throw new AuthFlowError(callback.error === 'access_denied' ? 'cancelled' : 'failed');
  await ports.exchangeCode(callback.code);
}
