import { createVerify, generateKeyPairSync, verify } from 'node:crypto';

import {
  DEFAULT_DEVICE_URLS,
  deviceCheckApi,
  deviceUrlsFrom,
  googleAccessToken,
  playIntegrityApi,
  signJwt,
  type Fetch,
} from './device-http';

const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ecPem = ec.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const rsaPem = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const NOW = new Date('2026-12-01T12:00:00Z');

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());

type Call = { url: string; init: Parameters<Fetch>[1] };
function fakeFetch(...replies: { status?: number; body: string }[]) {
  const calls: Call[] = [];
  const fn: Fetch = async (url, init) => {
    calls.push({ url, init });
    const r = replies.shift() ?? { body: '{}' };
    const status = r.status ?? 200;
    return { ok: status < 300, status, text: async () => r.body };
  };
  return { fn, calls };
}

describe('deviceUrlsFrom', () => {
  it('defaults to the real services and trims overrides', () => {
    expect(deviceUrlsFrom(() => undefined)).toEqual(DEFAULT_DEVICE_URLS);
    expect(deviceUrlsFrom((n) => ({ DEVICECHECK_API_URL: ' http://fake/v1/ ', PLAY_INTEGRITY_API_URL: 'http://p', GOOGLE_OAUTH_TOKEN_URL: '' })[n])).toEqual({
      deviceCheck: 'http://fake/v1',
      playIntegrity: 'http://p',
      googleToken: DEFAULT_DEVICE_URLS.googleToken,
    });
  });
});

describe('signJwt', () => {
  it('signs ES256 with a raw r||s signature', async () => {
    const jwt = await signJwt('ES256', ecPem, { kid: 'K' }, { iss: 'T' });
    const [h, c, s] = jwt.split('.');
    expect(decode(h)).toEqual({ alg: 'ES256', typ: 'JWT', kid: 'K' });
    expect(decode(c)).toEqual({ iss: 'T' });
    const ok = verify('sha256', Buffer.from(`${h}.${c}`), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
    expect(ok).toBe(true);
  });

  it('signs RS256, also with a key whose newlines were escaped', async () => {
    const jwt = await signJwt('RS256', rsaPem.replace(/\n/g, '\\n'), {}, { a: 1 });
    const [h, c, s] = jwt.split('.');
    expect(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(rsa.publicKey, Buffer.from(s, 'base64url'))).toBe(true);
  });
});

describe('deviceCheckApi', () => {
  const config = { teamId: 'TEAM', keyId: 'KID', privateKeyPem: ecPem, baseUrl: 'http://dc/v1' };

  it('reads bit 0 and writes it back', async () => {
    const f = fakeFetch({ body: '{"bit0":true,"bit1":false,"last_update_time":"2026-11"}' }, { body: '' });
    const bit = await deviceCheckApi(config, f.fn, () => NOW)('token');
    expect(bit.banned).toBe(true);
    expect(bit.setMonth).toBe('2026-11');
    await bit.set(false);
    expect(f.calls.map((c) => c.url)).toEqual(['http://dc/v1/query_two_bits', 'http://dc/v1/update_two_bits']);
    const query = JSON.parse(f.calls[0].init.body);
    expect(query).toEqual({ device_token: 'token', transaction_id: expect.any(String), timestamp: NOW.getTime() });
    expect(JSON.parse(f.calls[1].init.body)).toMatchObject({ device_token: 'token', bit0: false });
    const jwt = f.calls[0].init.headers.Authorization.replace('Bearer ', '');
    expect(decode(jwt.split('.')[0]).kid).toBe('KID');
    expect(decode(jwt.split('.')[1])).toEqual({ iss: 'TEAM', iat: NOW.getTime() / 1000 });
  });

  it('treats a device without bits as not banned', async () => {
    const f = fakeFetch({ body: 'Failed to find bit state' });
    expect((await deviceCheckApi(config, f.fn)('token')).banned).toBe(false);
  });

  it('throws on HTTP errors', async () => {
    const f = fakeFetch({ status: 400, body: 'Missing or badly formatted authorization token' });
    await expect(deviceCheckApi(config, f.fn)('token')).rejects.toThrow('devicecheck query_two_bits 400');
  });
});

describe('googleAccessToken', () => {
  it('exchanges a signed assertion and caches the token', async () => {
    const f = fakeFetch({ body: '{"access_token":"at","expires_in":3600}' }, { body: '{"access_token":"at2","expires_in":3600}' });
    let now = NOW;
    const token = googleAccessToken({ client_email: 'sa@x', private_key: rsaPem }, 'http://tok', f.fn, () => now);
    expect(await token()).toBe('at');
    expect(await token()).toBe('at');
    expect(f.calls).toHaveLength(1);
    const form = new URLSearchParams(f.calls[0].init.body);
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    expect(decode(form.get('assertion')!.split('.')[1])).toMatchObject({ iss: 'sa@x', aud: 'http://tok', scope: 'https://www.googleapis.com/auth/playintegrity' });
    now = new Date(NOW.getTime() + 3600_000);
    expect(await token()).toBe('at2');
  });

  it('throws when Google refuses', async () => {
    const f = fakeFetch({ status: 401, body: 'invalid_grant' });
    await expect(googleAccessToken({ client_email: 'sa@x', private_key: rsaPem }, 'http://tok', f.fn)()).rejects.toThrow('google token 401');
  });
});

describe('playIntegrityApi', () => {
  it('decodes a token and writes device recall', async () => {
    const f = fakeFetch({ body: '{"tokenPayloadExternal":{"appIntegrity":{"appRecognitionVerdict":"PLAY_RECOGNIZED"}}}' }, { body: '{}' }, { body: '' });
    const api = playIntegrityApi({ packageName: 'app.bostonhome', baseUrl: 'http://pi/v1', accessToken: async () => 'at' }, f.fn);
    expect(await api.decode('tok')).toEqual({ appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' } });
    expect(f.calls[0].url).toBe('http://pi/v1/app.bostonhome:decodeIntegrityToken');
    expect(f.calls[0].init.headers.Authorization).toBe('Bearer at');
    expect(JSON.parse(f.calls[0].init.body)).toEqual({ integrity_token: 'tok' });
    expect(await api.decode('tok')).toEqual({});
    await api.writeRecall('tok', true);
    expect(f.calls[2].url).toBe('http://pi/v1/app.bostonhome/deviceRecall:write');
    expect(JSON.parse(f.calls[2].init.body)).toEqual({ integrityToken: 'tok', newValues: { bitFirst: true } });
  });

  it('throws on HTTP errors', async () => {
    const f = fakeFetch({ status: 403, body: 'denied' });
    const api = playIntegrityApi({ packageName: 'p', baseUrl: 'http://pi/v1', accessToken: async () => 'at' }, f.fn);
    await expect(api.decode('tok')).rejects.toThrow('play integrity :decodeIntegrityToken 403');
  });
});
