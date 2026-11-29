// Verification of Apple App Attest attestations and assertions, following Apple's
// "Validating apps that connect to your server". Pure WebCrypto plus the small DER and CBOR
// readers next to this file.

import { decodeCbor } from './cbor.ts';
import { type Certificate, ecdsaDerToRaw, equalBytes, importEcKey, isSignedBy, OID, parseCertificate, pemToBytes, readTlv, TAG, value, children } from './der.ts';

/** Apple App Attestation Root CA (https://www.apple.com/certificateauthority/), valid until 2045. */
export const APPLE_APP_ATTEST_ROOT = `-----BEGIN CERTIFICATE-----
MIICITCCAaegAwIBAgIQC/O+DvHN0uD7jG5yH2IXmDAKBggqhkjOPQQDAzBSMSYw
JAYDVQQDDB1BcHBsZSBBcHAgQXR0ZXN0YXRpb24gUm9vdCBDQTETMBEGA1UECgwK
QXBwbGUgSW5jLjETMBEGA1UECAwKQ2FsaWZvcm5pYTAeFw0yMDAzMTgxODMyNTNa
Fw00NTAzMTUwMDAwMDBaMFIxJjAkBgNVBAMMHUFwcGxlIEFwcCBBdHRlc3RhdGlv
biBSb290IENBMRMwEQYDVQQKDApBcHBsZSBJbmMuMRMwEQYDVQQIDApDYWxpZm9y
bmlhMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAERTHhmLW07ATaFQIEVwTtT4dyctdh
NbJhFs/Ii2FdCgAHGbpphY3+d8qjuDngIN3WVhQUBHAoMeQ/cLiP1sOUtgjqK9au
Yen1mMEvRq9Sk3Jm5X8U62H+xTD3FE9TgS41o0IwQDAPBgNVHRMBAf8EBTADAQH/
MB0GA1UdDgQWBBSskRBTM72+aEH/pwyp5frq5eWKoTAOBgNVHQ8BAf8EBAMCAQYw
CgYIKoZIzj0EAwMDaAAwZQIwQgFGnByvsiVbpTKwSga0kP0e8EeDS4+sQmTvb7vn
53O5+FRXgeLhpJ06ysC5PrOyAjEAp5U4xDgEgllF7En3VcE3iexZZtKeYnpqtijV
oyFraWVIyd/dganmrduC1bmTBGwD
-----END CERTIFICATE-----`;

export type AttestEnvironment = 'development' | 'production';

export type AttestedKey = {
  keyId: string;
  /** SubjectPublicKeyInfo of the device key, kept to check later assertions. */
  publicKeySpki: Uint8Array;
  environment: AttestEnvironment;
};

export class AttestError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

const fail = (reason: string): never => {
  throw new AttestError(reason);
};

const encoder = new TextEncoder();
const sha256 = async (...parts: Uint8Array[]) => {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const joined = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    joined.set(p, at);
    at += p.length;
  }
  return new Uint8Array(await crypto.subtle.digest('SHA-256', joined));
};

export const base64ToBytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const AAGUID_DEVELOPMENT = encoder.encode('appattestdevelop');
const AAGUID_PRODUCTION = new Uint8Array([...encoder.encode('appattest'), 0, 0, 0, 0, 0, 0, 0]);

type AuthData = { rpIdHash: Uint8Array; counter: number; aaguid?: Uint8Array; credentialId?: Uint8Array };

function parseAuthData(data: Uint8Array, attested: boolean): AuthData {
  if (data.length < 37) fail('auth_data_short');
  const counter = new DataView(data.buffer, data.byteOffset + 33, 4).getUint32(0);
  const parsed: AuthData = { rpIdHash: data.subarray(0, 32), counter };
  if (attested) {
    if (data.length < 55) fail('auth_data_short');
    const idLength = (data[53] << 8) | data[54];
    if (data.length < 55 + idLength) fail('auth_data_short');
    parsed.aaguid = data.subarray(37, 53);
    parsed.credentialId = data.subarray(55, 55 + idLength);
  }
  return parsed;
}

/** The nonce Apple puts in the credential certificate: SEQUENCE { [1] { OCTET STRING } }. */
function certificateNonce(cert: Certificate): Uint8Array {
  const ext = cert.extensions.get(OID.appAttestNonce) ?? fail('nonce_missing');
  const seq = readTlv(ext, 0);
  const tagged = children(ext, seq)[0];
  if (seq.tag !== TAG.SEQUENCE || tagged?.tag !== 0xa1) fail('nonce_malformed');
  const octets = children(ext, tagged!)[0];
  if (octets?.tag !== TAG.OCTET_STRING) fail('nonce_malformed');
  return value(ext, octets!);
}

const within = (cert: Certificate, now: Date) => cert.notBefore <= now && now <= cert.notAfter;

/**
 * Verifies the attestation object of a new App Attest key.
 * `clientData` is what the app passed as the challenge (the key hashes it with SHA-256);
 * `appId` is "<team id>.<bundle id>".
 */
export async function verifyAttestation(input: {
  attestation: Uint8Array;
  clientData: Uint8Array;
  keyId: string;
  appId: string;
  now: Date;
  allowDevelopment: boolean;
  rootPem?: string;
}): Promise<AttestedKey> {
  const obj = decodeCbor(input.attestation);
  if (!(obj instanceof Map) || obj.get('fmt') !== 'apple-appattest') fail('format');
  const map = obj as Map<unknown, unknown>;
  const stmt = map.get('attStmt');
  const authData = map.get('authData');
  if (!(stmt instanceof Map) || !(authData instanceof Uint8Array)) fail('format');
  const x5c = (stmt as Map<unknown, unknown>).get('x5c');
  if (!Array.isArray(x5c) || x5c.length !== 2 || !x5c.every((c) => c instanceof Uint8Array)) fail('format');

  // 1. Certificate chain: credential certificate <- intermediate <- pinned Apple root.
  let leaf: Certificate, intermediate: Certificate, root: Certificate;
  try {
    [leaf, intermediate] = (x5c as Uint8Array[]).map(parseCertificate);
    root = parseCertificate(pemToBytes(input.rootPem ?? APPLE_APP_ATTEST_ROOT));
  } catch {
    return fail('certificate_malformed');
  }
  if (![leaf, intermediate, root].every((c) => within(c, input.now))) fail('certificate_expired');
  if (!(await isSignedBy(intermediate, root)) || !(await isSignedBy(leaf, intermediate))) fail('certificate_chain');

  // 2-4. The nonce binds the certificate to this challenge and this authenticator data.
  const nonce = await sha256(authData as Uint8Array, await sha256(input.clientData));
  if (!equalBytes(certificateNonce(leaf), nonce)) fail('nonce_mismatch');

  // 5. The key id is the SHA-256 of the public key.
  const keyId = base64ToBytes(input.keyId);
  if (!equalBytes(await sha256(leaf.publicKey), keyId)) fail('key_id_mismatch');

  // 6-9. Authenticator data: our app, a fresh key, Apple's AAGUID, the same credential.
  const auth = parseAuthData(authData as Uint8Array, true);
  if (!equalBytes(auth.rpIdHash, await sha256(encoder.encode(input.appId)))) fail('app_id_mismatch');
  if (auth.counter !== 0) fail('counter_not_zero');
  const environment: AttestEnvironment | null = equalBytes(auth.aaguid!, AAGUID_PRODUCTION)
    ? 'production'
    : equalBytes(auth.aaguid!, AAGUID_DEVELOPMENT)
      ? 'development'
      : null;
  if (!environment || (environment === 'development' && !input.allowDevelopment)) fail('environment');
  if (!equalBytes(auth.credentialId!, keyId)) fail('credential_id_mismatch');

  return { keyId: input.keyId, publicKeySpki: leaf.spki, environment: environment! };
}

/**
 * Verifies an assertion made with an attested key and returns its counter, which the caller
 * must check is greater than the last one it stored.
 */
export async function verifyAssertion(input: {
  assertion: Uint8Array;
  clientData: Uint8Array;
  publicKeySpki: Uint8Array;
  appId: string;
}): Promise<{ counter: number }> {
  const obj = decodeCbor(input.assertion);
  if (!(obj instanceof Map)) fail('format');
  const signature = (obj as Map<unknown, unknown>).get('signature');
  const authData = (obj as Map<unknown, unknown>).get('authenticatorData');
  if (!(signature instanceof Uint8Array) || !(authData instanceof Uint8Array)) fail('format');

  const nonce = await sha256(authData as Uint8Array, await sha256(input.clientData));
  const { key, size } = await importEcKey({ spki: input.publicKeySpki, curve: OID.p256 });
  let valid = false;
  try {
    valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      ecdsaDerToRaw(signature as Uint8Array, size),
      nonce.slice().buffer as ArrayBuffer,
    );
  } catch {
    valid = false;
  }
  if (!valid) fail('signature');

  const auth = parseAuthData(authData as Uint8Array, false);
  if (!equalBytes(auth.rpIdHash, await sha256(encoder.encode(input.appId)))) fail('app_id_mismatch');
  return { counter: auth.counter };
}
