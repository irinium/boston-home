// The app side of a device check-in. Pure logic over ports; the native adapters live in
// ../native.ts. See supabase/functions/_shared/device-check-in.ts for the server side.

export type Reply = { status: number; body: Record<string, unknown> };

export type DevicePorts = {
  platform: 'ios' | 'android' | 'other';
  /** Calls an Edge Function and returns its status and JSON body, also for error statuses. */
  call(name: 'device-challenge' | 'device-check-in', body?: Record<string, unknown>): Promise<Reply>;
  ios: {
    isSupported: boolean;
    generateKey(): Promise<string>;
    attestKey(keyId: string, challenge: string): Promise<string>;
    generateAssertion(keyId: string, challenge: string): Promise<string>;
    /** A DeviceCheck token, or null where DeviceCheck is not available. */
    deviceToken(): Promise<string | null>;
    /** Lowercase hex SHA-256 of a string. */
    sha256Hex(text: string): Promise<string>;
  };
  android: {
    prepare(): Promise<void>;
    requestToken(requestHash: string): Promise<string>;
  };
  /** Where the attested App Attest key id is kept between launches. */
  keyStore: { get(): Promise<string | null>; set(keyId: string): Promise<void>; remove(): Promise<void> };
};

export type CheckInResult = 'ok' | 'unverified' | 'suspended' | 'skipped' | 'unsupported' | 'failed';

async function challenge(ports: DevicePorts): Promise<string | 'skipped' | null> {
  const reply = await ports.call('device-challenge');
  if (reply.body.status === 'skipped') return 'skipped';
  return reply.status === 200 && typeof reply.body.challenge === 'string' ? reply.body.challenge : null;
}

function result(reply: Reply): CheckInResult {
  if (reply.status === 403) return 'unverified';
  if (reply.status !== 200) return 'failed';
  const status = reply.body.status;
  return status === 'ok' || status === 'unverified' || status === 'suspended' || status === 'skipped' ? status : 'failed';
}

/**
 * What the App Attest key signs: the challenge, bound to the DeviceCheck token when there is one,
 * so the server knows the token comes from this device. Mirrors signedClientData on the server.
 */
export async function signedChallenge(ports: DevicePorts, challenge: string, deviceToken: string | null): Promise<string> {
  return deviceToken ? `${challenge}.${await ports.ios.sha256Hex(deviceToken)}` : challenge;
}

async function checkInIos(ports: DevicePorts, first: string, retried = false): Promise<CheckInResult> {
  const deviceToken = await ports.ios.deviceToken().catch(() => null);
  const signed = await signedChallenge(ports, first, deviceToken);
  const stored = await ports.keyStore.get();
  if (stored) {
    const assertion = await ports.ios.generateAssertion(stored, signed);
    const reply = await ports.call('device-check-in', { platform: 'ios', challenge: first, key_id: stored, assertion, device_token: deviceToken });
    if (reply.status !== 409 || retried) return result(reply);
    // The server does not know this key: forget it and attest a new one with a new challenge.
    await ports.keyStore.remove();
    const next = await challenge(ports);
    if (next === 'skipped') return 'skipped';
    return next ? checkInIos(ports, next, true) : 'failed';
  }
  const keyId = await ports.ios.generateKey();
  const attestation = await ports.ios.attestKey(keyId, signed);
  const reply = await ports.call('device-check-in', { platform: 'ios', challenge: first, key_id: keyId, attestation, device_token: deviceToken });
  const outcome = result(reply);
  // A key counts as attested only once the server has stored it.
  if (outcome === 'ok' || outcome === 'suspended') await ports.keyStore.set(keyId);
  return outcome;
}

/** Proves to the server that this is the real app on a real device. Never throws. */
export async function checkInDevice(ports: DevicePorts): Promise<CheckInResult> {
  if (ports.platform === 'other' || (ports.platform === 'ios' && !ports.ios.isSupported)) return 'unsupported';
  try {
    const first = await challenge(ports);
    if (first === 'skipped') return 'skipped';
    if (!first) return 'failed';
    if (ports.platform === 'ios') return await checkInIos(ports, first);
    await ports.android.prepare();
    const token = await ports.android.requestToken(first);
    return result(await ports.call('device-check-in', { platform: 'android', challenge: first, integrity_token: token }));
  } catch {
    return 'failed';
  }
}
