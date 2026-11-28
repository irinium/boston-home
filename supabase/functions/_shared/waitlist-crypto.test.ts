import { webcrypto } from 'node:crypto';

import { byteaHex, clientKeyer, newToken, sha256 } from './waitlist-crypto';

const crypto = webcrypto as unknown as Crypto;

it('makes 64-character random hex tokens', () => {
  const a = newToken(crypto);
  expect(a).toMatch(/^[0-9a-f]{64}$/);
  expect(newToken(crypto)).not.toBe(a);
});

it('hashes like Postgres sha256()', async () => {
  expect(byteaHex(await sha256('abc', crypto))).toBe(
    '\\xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});

it('keys client hashes with the secret', async () => {
  const a = clientKeyer('s1', crypto);
  const b = clientKeyer('s2', crypto);
  expect(await a('203.0.113.7')).toMatch(/^[0-9a-f]{64}$/);
  expect(await a('203.0.113.7')).toBe(await a('203.0.113.7'));
  expect(await a('203.0.113.7')).not.toBe(await b('203.0.113.7'));
  expect(() => clientKeyer('', crypto)).toThrow('WAITLIST_SECRET');
});
