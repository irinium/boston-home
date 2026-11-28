// The Expo push service adapter for Deno Edge Functions.
import type { PushApi, PushTicket } from './notify.ts';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Well below the outbox claim lock (10 minutes), so a hanging request never causes a resend. */
export const PUSH_TIMEOUT_MS = 30_000;

export type ExpoPushOptions = {
  /** Required: "enhanced push security" must be on, so a leaked device token is useless alone. */
  accessToken: string;
  /** Override for local runs against a stub; defaults to the real Expo service. */
  url?: string;
  timeoutMs?: number;
};

/** Posts messages to the Expo push service. Rejects when the request fails as a whole. */
export function expoPushApi({ accessToken, url, timeoutMs = PUSH_TIMEOUT_MS }: ExpoPushOptions): PushApi {
  if (!accessToken) throw new Error('EXPO_ACCESS_TOKEN is required');
  const endpoint = url || EXPO_PUSH_URL;
  return async (messages) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`expo push http ${res.status}`);
    const body = (await res.json()) as { data?: PushTicket[] };
    if (!Array.isArray(body.data)) throw new Error('expo push: no tickets');
    return body.data;
  };
}
