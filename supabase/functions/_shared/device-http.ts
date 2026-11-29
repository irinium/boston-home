// HTTP adapters for device integrity: Apple DeviceCheck and Google Play Integrity.
// Base URLs come from the environment (see `deviceUrlsFrom`), so tests and staging can point
// them at fakes. Only WebCrypto and fetch: runs in Deno and in Jest.
import type { DeviceBanBit, PlayPayload } from './device-check-in.ts';

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export type DeviceUrls = { deviceCheck: string; googleToken: string; playIntegrity: string };

export const DEFAULT_DEVICE_URLS: DeviceUrls = {
  deviceCheck: 'https://api.devicecheck.apple.com/v1',
  googleToken: 'https://oauth2.googleapis.com/token',
  playIntegrity: 'https://playintegrity.googleapis.com/v1',
};

/** Apple's DeviceCheck server for development builds. */
export const DEVICECHECK_DEVELOPMENT_URL = 'https://api.development.devicecheck.apple.com/v1';

export function deviceUrlsFrom(env: (name: string) => string | undefined): DeviceUrls {
  const trim = (v: string | undefined, fallback: string) => (v && v.trim() ? v.trim().replace(/\/+$/, '') : fallback);
  return {
    deviceCheck: trim(env('DEVICECHECK_API_URL'), DEFAULT_DEVICE_URLS.deviceCheck),
    googleToken: trim(env('GOOGLE_OAUTH_TOKEN_URL'), DEFAULT_DEVICE_URLS.googleToken),
    playIntegrity: trim(env('PLAY_INTEGRITY_API_URL'), DEFAULT_DEVICE_URLS.playIntegrity),
  };
}

// ---------------------------------------------------------------- JWT

const base64url = (bytes: Uint8Array | string) => {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let s = '';
  for (const b of raw) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const pkcs8 = (pem: string) => {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0)).buffer as ArrayBuffer;
};

/** Signs a compact JWT with an ES256 (Apple .p8) or RS256 (Google service account) PKCS#8 key. */
export async function signJwt(alg: 'ES256' | 'RS256', privateKeyPem: string, header: Record<string, unknown>, claims: Record<string, unknown>) {
  const params = alg === 'ES256' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('pkcs8', pkcs8(privateKeyPem), params, false, ['sign']);
  const input = `${base64url(JSON.stringify({ alg, typ: 'JWT', ...header }))}.${base64url(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input));
  return `${input}.${base64url(new Uint8Array(sig))}`;
}

// ---------------------------------------------------------------- Apple DeviceCheck

export type DeviceCheckConfig = { teamId: string; keyId: string; privateKeyPem: string; baseUrl: string };

/** Bit 0 of Apple's two DeviceCheck bits marks a banned device. Bit 1 is unused. */
export function deviceCheckApi(config: DeviceCheckConfig, fetchFn: Fetch, now: () => Date = () => new Date()) {
  const call = async (path: string, body: Record<string, unknown>) => {
    const jwt = await signJwt('ES256', config.privateKeyPem, { kid: config.keyId }, { iss: config.teamId, iat: Math.floor(now().getTime() / 1000) });
    const res = await fetchFn(`${config.baseUrl}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, transaction_id: crypto.randomUUID(), timestamp: now().getTime() }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`devicecheck ${path} ${res.status}: ${text.slice(0, 200)}`);
    return text;
  };

  return async (deviceToken: string): Promise<DeviceBanBit> => {
    const text = await call('query_two_bits', { device_token: deviceToken });
    // A device whose bits were never set answers 200 with a plain-text message, not JSON.
    let state: { bit0?: unknown; last_update_time?: unknown } = {};
    try {
      state = JSON.parse(text);
    } catch {
      state = {};
    }
    return {
      banned: state.bit0 === true,
      setMonth: typeof state.last_update_time === 'string' ? state.last_update_time : null,
      set: async (value) => void (await call('update_two_bits', { device_token: deviceToken, bit0: value })),
    };
  };
}

// ---------------------------------------------------------------- Google Play Integrity

export type ServiceAccount = { client_email: string; private_key: string };

const PLAY_SCOPE = 'https://www.googleapis.com/auth/playintegrity';

/** An OAuth access token for a service account, cached until shortly before it expires. */
export function googleAccessToken(account: ServiceAccount, tokenUrl: string, fetchFn: Fetch, now: () => Date = () => new Date()) {
  let cached: { token: string; until: number } | null = null;
  return async () => {
    const t = now().getTime();
    if (cached && cached.until > t) return cached.token;
    const iat = Math.floor(t / 1000);
    const assertion = await signJwt('RS256', account.private_key, {}, { iss: account.client_email, scope: PLAY_SCOPE, aud: tokenUrl, iat, exp: iat + 3600 });
    const res = await fetchFn(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`google token ${res.status}: ${text.slice(0, 200)}`);
    const data = JSON.parse(text);
    cached = { token: data.access_token, until: t + (Number(data.expires_in) - 60) * 1000 };
    return cached.token;
  };
}

export function playIntegrityApi(config: { packageName: string; baseUrl: string; accessToken: () => Promise<string> }, fetchFn: Fetch) {
  const call = async (path: string, body: Record<string, unknown>) => {
    const res = await fetchFn(`${config.baseUrl}/${encodeURIComponent(config.packageName)}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await config.accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`play integrity ${path} ${res.status}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : {};
  };
  return {
    decode: async (integrityToken: string): Promise<PlayPayload> =>
      (await call(':decodeIntegrityToken', { integrity_token: integrityToken })).tokenPayloadExternal ?? {},
    writeRecall: async (integrityToken: string, banned: boolean) => {
      await call('/deviceRecall:write', { integrityToken, newValues: { bitFirst: banned } });
    },
  };
}
