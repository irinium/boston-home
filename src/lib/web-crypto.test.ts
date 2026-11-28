import * as ExpoCrypto from 'expo-crypto';

import { installWebCrypto } from './web-crypto';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA384: 'SHA-384', SHA512: 'SHA-512' },
  getRandomValues: jest.fn((a: Uint8Array) => a.fill(7)),
  digest: jest.fn(async () => new Uint8Array([1, 2]).buffer),
}));

it('installs getRandomValues and subtle.digest where they are missing', async () => {
  const target: { crypto?: any } = {};
  installWebCrypto(target);
  expect(target.crypto.getRandomValues(new Uint8Array(2))).toEqual(new Uint8Array([7, 7]));
  const data = new Uint8Array([9]);
  expect(new Uint8Array(await target.crypto.subtle.digest('SHA-256', data))).toEqual(new Uint8Array([1, 2]));
  expect(ExpoCrypto.digest).toHaveBeenCalledWith('SHA-256', data);
  await target.crypto.subtle.digest({ name: 'sha-512' }, data);
  expect(ExpoCrypto.digest).toHaveBeenLastCalledWith('SHA-512', data);
  await expect(target.crypto.subtle.digest('MD5', data)).rejects.toThrow('Unsupported digest: MD5');
});

it('keeps a platform WebCrypto that exists', () => {
  const getRandomValues = jest.fn();
  const digest = jest.fn();
  const target = { crypto: { getRandomValues, subtle: { digest } } } as any;
  installWebCrypto(target);
  expect(target.crypto.getRandomValues).toBe(getRandomValues);
  expect(target.crypto.subtle.digest).toBe(digest);
});

it('adds subtle to a crypto that has only getRandomValues (as on Hermes with a polyfill)', () => {
  const target = { crypto: { getRandomValues: jest.fn() } } as any;
  installWebCrypto(target);
  expect(typeof target.crypto.subtle.digest).toBe('function');
});

it('runs on the real global by default', () => {
  expect(() => installWebCrypto()).not.toThrow();
  expect(typeof globalThis.crypto.subtle.digest).toBe('function');
});
