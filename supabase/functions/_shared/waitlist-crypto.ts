// Web Crypto helpers for the waitlist function (Deno and Node both provide globalThis.crypto).

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** 32 random bytes as URL-safe hex: the secret in a confirm / remove link. */
export function newToken(crypto: Crypto = globalThis.crypto): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256(text: string, crypto: Crypto = globalThis.crypto): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

/** HMAC-SHA-256 of the IP under a server secret, so the counters never hold a raw IP. */
export function clientKeyer(secret: string, crypto: Crypto = globalThis.crypto) {
  if (!secret) throw new Error('WAITLIST_SECRET is not set');
  const key = crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return async (ip: string) =>
    hex(new Uint8Array(await crypto.subtle.sign('HMAC', await key, new TextEncoder().encode(ip))));
}

/** Postgres bytea literal for PostgREST: \x followed by hex. */
export const byteaHex = (bytes: Uint8Array) => `\\x${hex(bytes)}`;
