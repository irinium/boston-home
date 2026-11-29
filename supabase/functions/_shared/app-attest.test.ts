import { encode } from 'cbor-x';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';

import development from './fixtures/attestation-development.json';
import production from './fixtures/attestation-production.json';
import { AttestError, base64ToBytes, verifyAssertion, verifyAttestation } from './app-attest';
import { decodeCbor } from './cbor';

const APP_ID = 'V8H6LQ9448.io.uebelacker.AppAttestExample';
const DURING = new Date('2024-06-01T00:00:00Z');
const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));

const input = (fixture: typeof production, over: Partial<Parameters<typeof verifyAttestation>[0]> = {}) => ({
  attestation: bytes(fixture.attestation),
  clientData: bytes(fixture.challenge),
  keyId: fixture.keyId,
  appId: APP_ID,
  now: DURING,
  allowDevelopment: false,
  ...over,
});

const reason = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e) => (e instanceof AttestError ? e.reason : `unexpected: ${e}`),
  );

describe('verifyAttestation (real Apple samples)', () => {
  it('accepts a production attestation and returns the device key', async () => {
    const key = await verifyAttestation(input(production));
    expect(key.environment).toBe('production');
    expect(key.keyId).toBe(production.keyId);
    expect(Buffer.from(key.publicKeySpki).toString('base64')).toMatch(/^MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE/);
  });

  it('accepts a development attestation only when allowed', async () => {
    expect(await reason(verifyAttestation(input(development, { now: new Date('2024-06-01T00:00:00Z') })))).toBe('environment');
    const key = await verifyAttestation(input(development, { allowDevelopment: true }));
    expect(key.environment).toBe('development');
  });

  it('rejects another challenge, key id or app', async () => {
    expect(await reason(verifyAttestation(input(production, { clientData: new TextEncoder().encode('other') })))).toBe('nonce_mismatch');
    expect(await reason(verifyAttestation(input(production, { keyId: development.keyId })))).toBe('key_id_mismatch');
    expect(await reason(verifyAttestation(input(production, { appId: 'TEAM.other.app' })))).toBe('app_id_mismatch');
  });

  it('rejects expired certificates', async () => {
    expect(await reason(verifyAttestation(input(production, { now: new Date('2026-11-28T00:00:00Z') })))).toBe('certificate_expired');
  });

  it('rejects a chain that does not lead to the pinned root', async () => {
    // Pinning the intermediate as the root: it did not sign itself, so the chain breaks.
    const obj = decodeCbor(bytes(production.attestation)) as Map<string, any>;
    const intermediate = obj.get('attStmt').get('x5c')[1] as Uint8Array;
    expect(await reason(verifyAttestation(input(production, { rootPem: pem(intermediate) })))).toBe('certificate_chain');
  });

  it.each([
    ['not CBOR', new Uint8Array([0xff])],
    ['another format', new Uint8Array(encode({ fmt: 'packed', attStmt: {}, authData: Buffer.alloc(0) }))],
    ['no certificates', new Uint8Array(encode({ fmt: 'apple-appattest', attStmt: { x5c: [] }, authData: Buffer.alloc(40) }))],
    ['broken certificates', new Uint8Array(encode({ fmt: 'apple-appattest', attStmt: { x5c: [Buffer.from([1]), Buffer.from([2])] }, authData: Buffer.alloc(40) }))],
  ])('rejects %s', async (_, attestation) => {
    expect(await reason(verifyAttestation(input(production, { attestation })))).not.toBe('ok');
  });

  it('checks the authenticator data even when the certificates are valid', async () => {
    const obj = decodeCbor(bytes(production.attestation)) as Map<string, any>;
    const authData = Buffer.from(obj.get('authData') as Uint8Array);
    const tamper = async (mutate: (b: Buffer) => void) => {
      const copy = Buffer.from(authData);
      mutate(copy);
      const att = new Uint8Array(encode({ fmt: 'apple-appattest', attStmt: { x5c: obj.get('attStmt').get('x5c').map(Buffer.from), receipt: Buffer.alloc(0) }, authData: copy }));
      return reason(verifyAttestation(input(production, { attestation: att })));
    };
    // Any change to the authenticator data changes the nonce, so the certificate no longer matches.
    expect(await tamper((b) => (b[36] = 1))).toBe('nonce_mismatch');
    expect(await tamper((b) => b.fill(0, 37, 53))).toBe('nonce_mismatch');
  });
});

function pem(der: Uint8Array) {
  return `-----BEGIN CERTIFICATE-----\n${Buffer.from(der).toString('base64')}\n-----END CERTIFICATE-----`;
}

describe('verifyAssertion', () => {
  // A real assertion from the same sample app, over the payload below, with counter 1.
  const ASSERTION = bytes(
    'omlzaWduYXR1cmVYRzBFAiBB8BGAwkmFCg1M5J0mOYEun0SUN1/lse79/7ypG9WiMQIhAIHvqj7eg59B1PMFX1CN4GMGlsgfFtdL30pHCf7G/dNRcWF1dGhlbnRpY2F0b3JEYXRhWCXKPdw7T3iujcFZbHVrHX0mDSMrNms5PzEbrFbQPRA6rEAAAAAB',
  );
  const SPKI = base64ToBytes(
    'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEg69t2YzgcPTLUx8Zgu+rbcikeaEL8Ppb+HG0QTIulz8YUB9tgv1pDRruWk87nZC3our56pzIWaqXEbaWyamdzA==',
  );
  const PAYLOAD = new TextEncoder().encode(
    '{"subject":"Lorem ipsum","message":"Lorem ipsum dolor sit amet, consectetur adipiscing elit."}',
  );

  it('accepts a real assertion and returns its counter', async () => {
    expect(await verifyAssertion({ assertion: ASSERTION, clientData: PAYLOAD, publicKeySpki: SPKI, appId: APP_ID })).toEqual({ counter: 1 });
  });

  it('rejects another payload, app or key', async () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const otherSpki = new Uint8Array(other.publicKey.export({ type: 'spki', format: 'der' }));
    expect(await reason(verifyAssertion({ assertion: ASSERTION, clientData: new Uint8Array([1]), publicKeySpki: SPKI, appId: APP_ID }))).toBe('signature');
    expect(await reason(verifyAssertion({ assertion: ASSERTION, clientData: PAYLOAD, publicKeySpki: otherSpki, appId: APP_ID }))).toBe('signature');
    expect(await reason(verifyAssertion({ assertion: ASSERTION, clientData: PAYLOAD, publicKeySpki: SPKI, appId: 'X.y' }))).toBe('app_id_mismatch');
  });

  it('verifies assertions made by a key it generated', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const spki = new Uint8Array(publicKey.export({ type: 'spki', format: 'der' }));
    const rpIdHash = createHash('sha256').update(APP_ID).digest();
    const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([0x40, 0, 0, 0, 7])]);
    const clientData = Buffer.from('challenge-1');
    const nonce = createHash('sha256').update(Buffer.concat([authenticatorData, createHash('sha256').update(clientData).digest()])).digest();
    const signature = sign('sha256', nonce, privateKey);
    const assertion = new Uint8Array(encode({ signature, authenticatorData }));
    expect(await verifyAssertion({ assertion, clientData, publicKeySpki: spki, appId: APP_ID })).toEqual({ counter: 7 });
    expect(await reason(verifyAssertion({ assertion: new Uint8Array(encode({ signature })), clientData, publicKeySpki: spki, appId: APP_ID }))).toBe('format');
    expect(await reason(verifyAssertion({ assertion: new Uint8Array(encode([1])), clientData, publicKeySpki: spki, appId: APP_ID }))).toBe('format');
    const short = new Uint8Array(encode({ signature, authenticatorData: Buffer.alloc(10) }));
    expect(await reason(verifyAssertion({ assertion: short, clientData, publicKeySpki: spki, appId: APP_ID }))).not.toBe('ok');
  });
});
