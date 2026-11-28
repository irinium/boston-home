import { createHash } from 'node:crypto';

import { AttestError } from './app-attest';
import { banIsCurrent, checkIn, PLAY_TOKEN_MAX_AGE_MS, signedClientData, type CheckInPorts, type PlayPayload } from './device-check-in';

const NOW = new Date('2026-12-01T12:00:00Z');
const CHALLENGE = 'c'.repeat(64);
const KEY = { keyId: 'key-1', publicKeySpki: new Uint8Array([1]), environment: 'production' as const };

const goodPlay = (over: PlayPayload = {}): PlayPayload => ({
  requestDetails: { requestPackageName: 'app.bostonhome', requestHash: CHALLENGE, timestampMillis: String(NOW.getTime() - 1000) },
  appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' },
  deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'], deviceRecall: { values: { bitFirst: false } } },
  ...over,
});

function setup(over: Partial<CheckInPorts> = {}) {
  const bit = { banned: false, setMonth: null as string | null, set: jest.fn(async (_b: boolean) => {}) };
  const ports: CheckInPorts = {
    mode: 'enforce',
    config: { appId: 'TEAM.app.bostonhome', packageName: 'app.bostonhome', allowDevelopment: false, banMaxAgeMonths: 12 },
    now: () => NOW,
    log: jest.fn(),
    consumeChallenge: jest.fn(async (_u: string, _c: string) => true),
    registerKey: jest.fn(async (_u: string, _k: typeof KEY) => true),
    deviceKey: jest.fn(async (_u: string, _k: string) => ({ publicKey: new Uint8Array([1]), signCount: 1 })),
    advanceKey: jest.fn(async (_u: string, _k: string, _c: number) => true),
    recordCheck: jest.fn(async (_u: string, _p: 'ios' | 'android', _ok: boolean, _v: string) => {}),
    banState: jest.fn(async (_u: string) => ({ isSuspended: false, exempt: false, bansDevice: false })),
    suspendForBan: jest.fn(async (_u: string) => true),
    appAttest: {
      verifyAttestation: jest.fn(async () => KEY),
      verifyAssertion: jest.fn(async () => ({ counter: 2 })),
    },
    deviceCheck: jest.fn(async (_t: string) => bit),
    play: { decode: jest.fn(async (_t: string) => goodPlay()), writeRecall: jest.fn(async (_t: string, _b: boolean) => {}) },
    ...over,
  };
  return { ports, bit };
}

const ios = (extra: Record<string, unknown> = {}) => ({ platform: 'ios', challenge: CHALLENGE, key_id: 'key-1', device_token: 'dt', ...extra });
const android = { platform: 'android', challenge: CHALLENGE, integrity_token: 'tok' };

describe('checkIn: requests', () => {
  it('does nothing when integrity is off', async () => {
    const { ports } = setup({ mode: 'off' });
    expect(await checkIn(ports, 'u', ios())).toEqual({ status: 200, body: { status: 'skipped' } });
    expect(ports.consumeChallenge).not.toHaveBeenCalled();
  });

  it.each([null, 'x', {}, { platform: 'web', challenge: CHALLENGE }, { platform: 'ios' }, { platform: 'ios', challenge: 'x'.repeat(200) }])(
    'refuses a malformed body %#',
    async (body) => {
      expect((await checkIn(setup().ports, 'u', body)).status).toBe(400);
    },
  );

  it('refuses a challenge that is unknown, used or expired', async () => {
    const { ports } = setup({ consumeChallenge: async () => false });
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 400, body: { error: 'challenge_invalid' } });
    expect(ports.recordCheck).not.toHaveBeenCalled();
  });

  it('refuses an iOS body without key or proof', async () => {
    expect(await checkIn(setup().ports, 'u', ios({ key_id: undefined, assertion: 'AA' }))).toEqual({ status: 400, body: { error: 'bad_request' } });
    expect(await checkIn(setup().ports, 'u', ios())).toEqual({ status: 400, body: { error: 'bad_request' } });
  });
});

describe('checkIn: iOS', () => {
  it('registers a newly attested key, signed over the challenge bound to the DeviceCheck token', async () => {
    const { ports } = setup();
    expect(await checkIn(ports, 'u', ios({ attestation: 'AAEC' }))).toEqual({ status: 200, body: { status: 'ok' } });
    const bound = `${CHALLENGE}.${createHash('sha256').update('dt').digest('hex')}`;
    expect(ports.appAttest.verifyAttestation).toHaveBeenCalledWith(
      expect.objectContaining({ attestation: new Uint8Array([0, 1, 2]), clientData: new TextEncoder().encode(bound), keyId: 'key-1', appId: 'TEAM.app.bostonhome', now: NOW, allowDevelopment: false }),
    );
    expect(ports.registerKey).toHaveBeenCalledWith('u', KEY);
    expect(ports.recordCheck).toHaveBeenCalledWith('u', 'ios', true, 'ok');
  });

  it('refuses a key that belongs to another account', async () => {
    const { ports } = setup({ registerKey: async () => false });
    expect(await checkIn(ports, 'u', ios({ attestation: 'AA' }))).toEqual({ status: 403, body: { error: 'key_conflict' } });
  });

  it('accepts an assertion that moves the counter forward', async () => {
    const { ports } = setup();
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 200, body: { status: 'ok' } });
    expect(ports.advanceKey).toHaveBeenCalledWith('u', 'key-1', 2);
  });

  it('refuses a replayed assertion', async () => {
    const { ports } = setup({ advanceKey: async () => false });
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 403, body: { error: 'replay' } });
  });

  it('asks the app to attest again when the key is unknown, in every mode', async () => {
    for (const mode of ['report', 'enforce'] as const) {
      const { ports } = setup({ mode, deviceKey: async () => null });
      expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 409, body: { error: 'key_unknown' } });
    }
  });

  it('reports a failed attestation with its reason, and blocks only when enforcing', async () => {
    const verifyAttestation = async () => Promise.reject(new AttestError('nonce_mismatch'));
    const enforce = setup({ appAttest: { verifyAttestation, verifyAssertion: jest.fn() } });
    expect(await checkIn(enforce.ports, 'u', ios({ attestation: 'AA' }))).toEqual({ status: 403, body: { error: 'nonce_mismatch' } });
    expect(enforce.ports.recordCheck).toHaveBeenCalledWith('u', 'ios', false, 'nonce_mismatch');
    const report = setup({ mode: 'report', appAttest: { verifyAttestation, verifyAssertion: jest.fn() } });
    expect(await checkIn(report.ports, 'u', ios({ attestation: 'AA' }))).toEqual({ status: 200, body: { status: 'unverified' } });
  });

  it('treats undecodable input as a failed check', async () => {
    const { ports } = setup();
    expect(await checkIn(ports, 'u', ios({ attestation: '***' }))).toEqual({ status: 403, body: { error: 'malformed' } });
  });

  it('works without DeviceCheck, signing the bare challenge', async () => {
    const { ports } = setup({ deviceCheck: null });
    expect((await checkIn(ports, 'u', ios({ assertion: 'AA', device_token: undefined }))).status).toBe(200);
    expect(ports.banState).not.toHaveBeenCalled();
    expect(ports.appAttest.verifyAssertion).toHaveBeenCalledWith(expect.objectContaining({ clientData: new TextEncoder().encode(CHALLENGE) }));
  });

  it('requires the DeviceCheck token when DeviceCheck is on, so a banned device cannot leave it out', async () => {
    const { ports } = setup();
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA', device_token: undefined }))).toEqual({ status: 403, body: { error: 'device_token_missing' } });
    expect(ports.recordCheck).toHaveBeenCalledWith('u', 'ios', false, 'device_token_missing');
  });

  it('carries on when DeviceCheck is down', async () => {
    const { ports } = setup({ deviceCheck: async () => Promise.reject(new Error('503')) });
    expect((await checkIn(ports, 'u', ios({ assertion: 'AA' }))).status).toBe(200);
    expect(ports.log).toHaveBeenCalledWith('devicecheck unavailable', 'Error: 503');
  });
});

describe('checkIn: Android', () => {
  it('accepts a genuine app on a genuine device', async () => {
    const { ports } = setup();
    expect(await checkIn(ports, 'u', android)).toEqual({ status: 200, body: { status: 'ok' } });
    expect(ports.play!.decode).toHaveBeenCalledWith('tok');
    expect(ports.recordCheck).toHaveBeenCalledWith('u', 'android', true, 'ok');
  });

  it.each<[string, PlayPayload]>([
    ['package_mismatch', goodPlay({ requestDetails: { requestPackageName: 'evil', requestHash: CHALLENGE, timestampMillis: String(NOW.getTime()) } })],
    ['nonce_mismatch', goodPlay({ requestDetails: { requestPackageName: 'app.bostonhome', requestHash: 'other', timestampMillis: String(NOW.getTime()) } })],
    ['token_stale', goodPlay({ requestDetails: { requestPackageName: 'app.bostonhome', requestHash: CHALLENGE, timestampMillis: String(NOW.getTime() - PLAY_TOKEN_MAX_AGE_MS - 1) } })],
    ['token_stale', goodPlay({ requestDetails: { requestPackageName: 'app.bostonhome', requestHash: CHALLENGE } })],
    ['app_unrecognized', goodPlay({ appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION' } })],
    ['device_integrity', goodPlay({ deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_BASIC_INTEGRITY'] } })],
    ['package_mismatch', {}],
  ])('refuses %s', async (verdict, payload) => {
    const { ports } = setup({ play: { decode: async () => payload, writeRecall: jest.fn() } });
    expect(await checkIn(ports, 'u', android)).toEqual({ status: 403, body: { error: verdict } });
  });

  it('refuses a token Google cannot decode', async () => {
    const { ports } = setup({ play: { decode: async () => Promise.reject(new Error('400')), writeRecall: jest.fn() } });
    expect(await checkIn(ports, 'u', android)).toEqual({ status: 403, body: { error: 'token_invalid' } });
  });

  it('needs a token and a configured server', async () => {
    expect(await checkIn(setup().ports, 'u', { ...android, integrity_token: '' })).toEqual({ status: 400, body: { error: 'bad_request' } });
    expect(await checkIn(setup({ play: null }).ports, 'u', android)).toEqual({ status: 503, body: { error: 'not_configured' } });
  });
});

describe('checkIn: device bans', () => {
  it('suspends an account that checks in from a banned device', async () => {
    const { ports, bit } = setup();
    bit.banned = true;
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 200, body: { status: 'suspended' } });
    expect(ports.suspendForBan).toHaveBeenCalledWith('u');
  });

  it('suspends from a banned device even when the integrity check fails', async () => {
    const { ports, bit } = setup({ advanceKey: async () => false });
    bit.banned = true;
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 200, body: { status: 'suspended' } });
  });

  it('bans the device of a suspended account', async () => {
    const { ports, bit } = setup({ banState: async () => ({ isSuspended: true, exempt: false, bansDevice: true }) });
    await checkIn(ports, 'u', ios({ assertion: 'AA' }));
    expect(bit.set).toHaveBeenCalledWith(true);
  });

  it('does not ban the device for a suspension that does not ban devices (automatic)', async () => {
    const { ports, bit } = setup({ banState: async () => ({ isSuspended: true, exempt: false, bansDevice: false }) });
    await checkIn(ports, 'u', ios({ assertion: 'AA' }));
    expect(bit.set).not.toHaveBeenCalled();
  });

  it('never writes a bit after a failed check, so a token without proof cannot ban another device', async () => {
    const { ports, bit } = setup({ advanceKey: async () => false, banState: async () => ({ isSuspended: true, exempt: false, bansDevice: true }) });
    await checkIn(ports, 'u', ios({ assertion: 'AA' }));
    expect(bit.set).not.toHaveBeenCalled();
    const exempt = setup({ advanceKey: async () => false, banState: async () => ({ isSuspended: false, exempt: true, bansDevice: false }) });
    exempt.bit.banned = true;
    await checkIn(exempt.ports, 'u', ios({ assertion: 'AA' }));
    expect(exempt.bit.set).not.toHaveBeenCalled();
  });

  it('ignores a ban older than the configured months', async () => {
    const { ports, bit } = setup();
    bit.banned = true;
    bit.setMonth = '2025-11';
    expect((await checkIn(ports, 'u', ios({ assertion: 'AA' }))).body).toEqual({ status: 'ok' });
    expect(ports.suspendForBan).not.toHaveBeenCalled();
  });

  it('leaves an already suspended account on a banned device alone', async () => {
    const { ports, bit } = setup({ banState: async () => ({ isSuspended: true, exempt: false, bansDevice: true }) });
    bit.banned = true;
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 200, body: { status: 'ok' } });
    expect(ports.suspendForBan).not.toHaveBeenCalled();
    expect(bit.set).not.toHaveBeenCalled();
  });

  it('clears the device ban of an account whose suspension a moderator lifted', async () => {
    const { ports, bit } = setup({ banState: async () => ({ isSuspended: false, exempt: true, bansDevice: false }) });
    bit.banned = true;
    expect(await checkIn(ports, 'u', ios({ assertion: 'AA' }))).toEqual({ status: 200, body: { status: 'ok' } });
    expect(bit.set).toHaveBeenCalledWith(false);
    expect(ports.suspendForBan).not.toHaveBeenCalled();
  });

  it('does nothing for an exempt suspended account on a clean device, or an unknown account', async () => {
    const a = setup({ banState: async () => ({ isSuspended: true, exempt: true, bansDevice: false }) });
    await checkIn(a.ports, 'u', ios({ assertion: 'AA' }));
    expect(a.bit.set).not.toHaveBeenCalled();
    const b = setup({ banState: async () => null });
    b.bit.banned = true;
    expect((await checkIn(b.ports, 'u', ios({ assertion: 'AA' }))).body).toEqual({ status: 'ok' });
  });

  it('uses Play device recall on Android', async () => {
    const recall = (yyyymmFirst?: number) => ({ decode: async () => goodPlay({ deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'], deviceRecall: { values: { bitFirst: true }, writeDates: { yyyymmFirst } } } }), writeRecall: jest.fn(async (_t: string, _b: boolean) => {}) });
    const banned = setup({ play: recall(202611) });
    expect((await checkIn(banned.ports, 'u', android)).body).toEqual({ status: 'suspended' });
    const old = setup({ play: recall(202501) });
    expect((await checkIn(old.ports, 'u', android)).body).toEqual({ status: 'ok' });

    const clean = setup({ banState: async () => ({ isSuspended: true, exempt: false, bansDevice: true }) });
    await checkIn(clean.ports, 'u', android);
    expect(clean.ports.play!.writeRecall).toHaveBeenCalledWith('tok', true);
  });

  it('keeps the check-in working when the ban update fails', async () => {
    const { ports, bit } = setup({ suspendForBan: async () => Promise.reject(new Error('db')) });
    bit.banned = true;
    expect((await checkIn(ports, 'u', ios({ assertion: 'AA' }))).body).toEqual({ status: 'ok' });
    expect(ports.log).toHaveBeenCalledWith('device ban update failed', 'Error: db');
  });
});

describe('banIsCurrent and signedClientData', () => {
  const bit = (banned: boolean, setMonth?: string | null) => ({ banned, setMonth, set: async () => {} });
  it('counts a ban for the configured months, and an undated ban always', () => {
    expect(banIsCurrent(bit(false, '2026-11'), NOW, 12)).toBe(false);
    expect(banIsCurrent(bit(true, '2026-12'), NOW, 12)).toBe(true);
    expect(banIsCurrent(bit(true, '2026-01'), NOW, 12)).toBe(true);
    expect(banIsCurrent(bit(true, '2025-12'), NOW, 12)).toBe(false);
    expect(banIsCurrent(bit(true, null), NOW, 12)).toBe(true);
    expect(banIsCurrent(bit(true, 'junk'), NOW, 12)).toBe(true);
  });
  it('binds the token into what the key signs', async () => {
    expect(await signedClientData('c', null)).toBe('c');
    expect(await signedClientData('c', 'tok')).toBe(`c.${createHash('sha256').update('tok').digest('hex')}`);
  });
});
