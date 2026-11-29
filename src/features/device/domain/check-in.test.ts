import { checkInDevice, type DevicePorts, type Reply } from './check-in';

function setup(platform: DevicePorts['platform'], replies: Reply[], stored: string | null = null) {
  let key = stored;
  const ports: DevicePorts = {
    platform,
    call: jest.fn(async (_name: string, _body?: Record<string, unknown>) => replies.shift() ?? { status: 500, body: {} }),
    ios: {
      isSupported: true,
      generateKey: jest.fn(async () => 'new-key'),
      attestKey: jest.fn(async (_k: string, _c: string) => 'attestation'),
      generateAssertion: jest.fn(async (_k: string, _c: string) => 'assertion'),
      deviceToken: jest.fn(async () => 'dt'),
      sha256Hex: jest.fn(async (t: string) => `h(${t})`),
    },
    android: {
      prepare: jest.fn(async () => {}),
      requestToken: jest.fn(async (_h: string) => 'integrity'),
    },
    keyStore: {
      get: jest.fn(async () => key),
      set: jest.fn(async (k: string) => void (key = k)),
      remove: jest.fn(async () => void (key = null)),
    },
  };
  return { ports, key: () => key };
}

const challenge = (c: string): Reply => ({ status: 200, body: { challenge: c } });
const ok: Reply = { status: 200, body: { status: 'ok' } };

describe('checkInDevice', () => {
  it('is unsupported on web and on iOS devices without App Attest', async () => {
    expect(await checkInDevice(setup('other', []).ports)).toBe('unsupported');
    const s = setup('ios', []);
    s.ports.ios.isSupported = false;
    expect(await checkInDevice(s.ports)).toBe('unsupported');
    expect(s.ports.call).not.toHaveBeenCalled();
  });

  it('stops when the server has integrity checks off', async () => {
    expect(await checkInDevice(setup('ios', [{ status: 200, body: { status: 'skipped' } }]).ports)).toBe('skipped');
  });

  it('fails quietly without a challenge, or when anything throws', async () => {
    expect(await checkInDevice(setup('ios', [{ status: 429, body: { error: 'rate_limited' } }]).ports)).toBe('failed');
    const s = setup('ios', [challenge('c1')]);
    s.ports.ios.attestKey = async () => Promise.reject(new Error('not supported on simulator'));
    expect(await checkInDevice(s.ports)).toBe('failed');
  });

  it('attests a new key on first launch and keeps it once the server stored it', async () => {
    const s = setup('ios', [challenge('c1'), ok]);
    expect(await checkInDevice(s.ports)).toBe('ok');
    expect(s.ports.ios.attestKey).toHaveBeenCalledWith('new-key', 'c1.h(dt)');
    expect(s.ports.call).toHaveBeenLastCalledWith('device-check-in', {
      platform: 'ios', challenge: 'c1', key_id: 'new-key', attestation: 'attestation', device_token: 'dt',
    });
    expect(s.key()).toBe('new-key');
  });

  it('does not keep a key the server refused', async () => {
    const s = setup('ios', [challenge('c1'), { status: 403, body: { error: 'nonce_mismatch' } }]);
    expect(await checkInDevice(s.ports)).toBe('unverified');
    expect(s.key()).toBeNull();
  });

  it('signs an assertion with a known key, without a DeviceCheck token if there is none', async () => {
    const s = setup('ios', [challenge('c1'), { status: 200, body: { status: 'suspended' } }], 'old-key');
    s.ports.ios.deviceToken = async () => Promise.reject(new Error('no token'));
    expect(await checkInDevice(s.ports)).toBe('suspended');
    expect(s.ports.ios.generateAssertion).toHaveBeenCalledWith('old-key', 'c1');
    // Without a DeviceCheck token the bare challenge is signed.
    expect(s.ports.call).toHaveBeenLastCalledWith('device-check-in', {
      platform: 'ios', challenge: 'c1', key_id: 'old-key', assertion: 'assertion', device_token: null,
    });
  });

  it('attests again, once, when the server does not know the key', async () => {
    const unknown: Reply = { status: 409, body: { error: 'key_unknown' } };
    const s = setup('ios', [challenge('c1'), unknown, challenge('c2'), ok], 'old-key');
    expect(await checkInDevice(s.ports)).toBe('ok');
    expect(s.ports.ios.attestKey).toHaveBeenCalledWith('new-key', 'c2.h(dt)');
    expect(s.key()).toBe('new-key');

    const twice = setup('ios', [challenge('c1'), unknown, challenge('c2'), unknown], 'old-key');
    twice.ports.ios.generateKey = async () => 'other-key';
    twice.ports.keyStore.get = async () => 'stuck-key';
    expect(await checkInDevice(twice.ports)).toBe('failed');
  });

  it('gives up the retry when the second challenge fails or is skipped', async () => {
    const unknown: Reply = { status: 409, body: { error: 'key_unknown' } };
    expect(await checkInDevice(setup('ios', [challenge('c1'), unknown, { status: 500, body: {} }], 'k').ports)).toBe('failed');
    expect(await checkInDevice(setup('ios', [challenge('c1'), unknown, { status: 200, body: { status: 'skipped' } }], 'k').ports)).toBe('skipped');
  });

  it('uses Play Integrity on Android with the challenge as request hash', async () => {
    const s = setup('android', [challenge('c1'), { status: 200, body: { status: 'unverified' } }]);
    expect(await checkInDevice(s.ports)).toBe('unverified');
    expect(s.ports.android.prepare).toHaveBeenCalled();
    expect(s.ports.android.requestToken).toHaveBeenCalledWith('c1');
    expect(s.ports.call).toHaveBeenLastCalledWith('device-check-in', { platform: 'android', challenge: 'c1', integrity_token: 'integrity' });
  });

  it('treats an unexpected reply as failed', async () => {
    expect(await checkInDevice(setup('android', [challenge('c1'), { status: 200, body: { status: 'weird' } }]).ports)).toBe('failed');
    expect(await checkInDevice(setup('android', [challenge('c1'), { status: 502, body: {} }]).ports)).toBe('failed');
  });
});
