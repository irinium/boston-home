// The device check-in use case behind the `device-check-in` Edge Function.
//
// iOS: the first check-in of a device sends an App Attest attestation (a new key bound to the
// Secure Enclave and to this app); later ones send an assertion signed by that key. Android:
// a Play Integrity token whose request hash is the challenge. Either way the challenge is a
// one-time server nonce, so a token cannot be replayed.
//
// Device bans: a suspended account marks its device (DeviceCheck bit 0 on iOS, Play device
// recall bitFirst on Android). A banned device suspends any account that checks in from it,
// so a new account or a reinstall does not get round the ban. Apple and Google keep these
// bits per device; nothing that identifies the device or the person is stored here.
import { type AttestedKey, AttestError } from './app-attest.ts';
import type { IntegrityMode, Reply } from './device-guard.ts';

export type Platform = 'ios' | 'android';

/** The decoded Play Integrity payload: only the fields this check reads. */
export type PlayPayload = {
  requestDetails?: { requestPackageName?: string; requestHash?: string; timestampMillis?: string };
  appIntegrity?: { appRecognitionVerdict?: string; packageName?: string };
  deviceIntegrity?: {
    deviceRecognitionVerdict?: string[];
    deviceRecall?: { values?: { bitFirst?: boolean }; writeDates?: { yyyymmFirst?: number } };
  };
};

/** A ban signal kept by the platform for one device, with the month it was last written. */
export type DeviceBanBit = {
  banned: boolean;
  /** "YYYY-MM" of the last write, when the platform reports it. */
  setMonth?: string | null;
  set(banned: boolean): Promise<void>;
};

export type CheckInPorts = {
  mode: IntegrityMode;
  config: {
    /** "<team id>.<bundle id>" */
    appId: string;
    packageName: string;
    allowDevelopment: boolean;
    /** A device ban older than this many months no longer counts (a phone may change hands). */
    banMaxAgeMonths: number;
  };
  now(): Date;
  log(message: string, detail?: unknown): void;

  consumeChallenge(userId: string, challenge: string): Promise<boolean>;
  registerKey(userId: string, key: AttestedKey): Promise<boolean>;
  deviceKey(userId: string, keyId: string): Promise<{ publicKey: Uint8Array; signCount: number } | null>;
  advanceKey(userId: string, keyId: string, counter: number): Promise<boolean>;
  recordCheck(userId: string, platform: Platform, passed: boolean, verdict: string): Promise<void>;
  /** bansDevice: suspended in a way that bans her device (a moderator's suspension). */
  banState(userId: string): Promise<{ isSuspended: boolean; exempt: boolean; bansDevice: boolean } | null>;
  suspendForBan(userId: string): Promise<boolean>;

  appAttest: {
    verifyAttestation(input: { attestation: Uint8Array; clientData: Uint8Array; keyId: string; appId: string; now: Date; allowDevelopment: boolean }): Promise<AttestedKey>;
    verifyAssertion(input: { assertion: Uint8Array; clientData: Uint8Array; publicKeySpki: Uint8Array; appId: string }): Promise<{ counter: number }>;
  };
  /** Apple DeviceCheck two bits for a DCDevice token; null when not configured. */
  deviceCheck: ((deviceToken: string) => Promise<DeviceBanBit>) | null;
  play: {
    decode(integrityToken: string): Promise<PlayPayload>;
    /** Play device recall; writes need the same integrity token. */
    writeRecall(integrityToken: string, banned: boolean): Promise<void>;
  } | null;
};

/** Default for `banMaxAgeMonths`. */
export const DEVICE_BAN_MAX_AGE_MONTHS = 12;

/** How old a Play Integrity token may be. */
export const PLAY_TOKEN_MAX_AGE_MS = 10 * 60 * 1000;

const MAX_FIELD = 16 * 1024;
const str = (v: unknown, max = MAX_FIELD): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

type Outcome = { passed: boolean; verdict: string; ban: DeviceBanBit | null; status?: number };

const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const encoder = new TextEncoder();

const sha256Hex = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * What the App Attest key signs: the challenge, bound to the DeviceCheck token when there is one
 * ("<challenge>.<hex sha256(token)>"), so the token cannot be dropped or swapped for another.
 * The app builds the same string (src/features/device/domain/check-in.ts).
 */
export async function signedClientData(challenge: string, deviceToken: string | null): Promise<string> {
  return deviceToken ? `${challenge}.${await sha256Hex(deviceToken)}` : challenge;
}

async function checkIos(ports: CheckInPorts, userId: string, body: Record<string, unknown>, challenge: string): Promise<Outcome> {
  const keyId = str(body.key_id, 128);
  const attestation = str(body.attestation);
  const assertion = str(body.assertion);
  const deviceToken = str(body.device_token);
  const ban = deviceToken && ports.deviceCheck
    ? await ports.deviceCheck(deviceToken).catch((e) => {
        ports.log('devicecheck unavailable', String(e));
        return null;
      })
    : null;
  if (!keyId || (!attestation && !assertion)) return { passed: false, verdict: 'bad_request', ban, status: 400 };
  // With DeviceCheck on, the token is required: without it a banned device would just leave it out.
  if (ports.deviceCheck && !deviceToken) return { passed: false, verdict: 'device_token_missing', ban };

  const clientData = encoder.encode(await signedClientData(challenge, deviceToken));
  try {
    if (attestation) {
      const key = await ports.appAttest.verifyAttestation({
        attestation: b64(attestation),
        clientData,
        keyId,
        appId: ports.config.appId,
        now: ports.now(),
        allowDevelopment: ports.config.allowDevelopment,
      });
      if (!(await ports.registerKey(userId, key))) return { passed: false, verdict: 'key_conflict', ban };
      return { passed: true, verdict: 'ok', ban };
    }
    const stored = await ports.deviceKey(userId, keyId);
    // The key was never attested for this account (or the database was reset): attest again.
    if (!stored) return { passed: false, verdict: 'key_unknown', ban, status: 409 };
    const { counter } = await ports.appAttest.verifyAssertion({
      assertion: b64(assertion!),
      clientData,
      publicKeySpki: stored.publicKey,
      appId: ports.config.appId,
    });
    if (!(await ports.advanceKey(userId, keyId, counter))) return { passed: false, verdict: 'replay', ban };
    return { passed: true, verdict: 'ok', ban };
  } catch (e) {
    if (e instanceof AttestError) return { passed: false, verdict: e.reason, ban };
    // Garbage that is not even CBOR or base64 is a failed check, not a server error.
    return { passed: false, verdict: 'malformed', ban };
  }
}

async function checkAndroid(ports: CheckInPorts, body: Record<string, unknown>, challenge: string): Promise<Outcome> {
  const token = str(body.integrity_token);
  if (!token) return { passed: false, verdict: 'bad_request', ban: null, status: 400 };
  if (!ports.play) return { passed: false, verdict: 'not_configured', ban: null, status: 503 };
  const play = ports.play;

  let payload: PlayPayload;
  try {
    payload = await play.decode(token);
  } catch (e) {
    ports.log('play integrity decode failed', String(e));
    return { passed: false, verdict: 'token_invalid', ban: null };
  }

  const recall = payload.deviceIntegrity?.deviceRecall?.values;
  const written = payload.deviceIntegrity?.deviceRecall?.writeDates?.yyyymmFirst;
  const ban: DeviceBanBit | null = recall
    ? {
        banned: recall.bitFirst === true,
        setMonth: written ? `${String(written).slice(0, 4)}-${String(written).slice(4, 6)}` : null,
        set: (b) => play.writeRecall(token, b),
      }
    : null;

  const request = payload.requestDetails ?? {};
  const age = ports.now().getTime() - Number(request.timestampMillis);
  const verdict =
    request.requestPackageName !== ports.config.packageName
      ? 'package_mismatch'
      : request.requestHash !== challenge
        ? 'nonce_mismatch'
        : !(age >= -60_000 && age <= PLAY_TOKEN_MAX_AGE_MS)
          ? 'token_stale'
          : payload.appIntegrity?.appRecognitionVerdict !== 'PLAY_RECOGNIZED'
            ? 'app_unrecognized'
            : !payload.deviceIntegrity?.deviceRecognitionVerdict?.includes('MEETS_DEVICE_INTEGRITY')
              ? 'device_integrity'
              : 'ok';
  return { passed: verdict === 'ok', verdict, ban };
}

/** Whether a ban bit still counts: set, and written within the last `maxMonths` months. */
export function banIsCurrent(ban: DeviceBanBit, now: Date, maxMonths: number): boolean {
  if (!ban.banned) return false;
  const m = /^(\d{4})-(\d{2})$/.exec(ban.setMonth ?? '');
  if (!m) return true; // no date reported: keep the ban rather than drop it
  const age = (now.getUTCFullYear() - Number(m[1])) * 12 + (now.getUTCMonth() + 1 - Number(m[2]));
  return age < maxMonths;
}

/**
 * Applies device bans in both directions. Returns true when this check-in suspended the account.
 * - banned device, account not suspended and not exempt: suspend it;
 * - banned device, exempt account (a moderator lifted her suspension): clear the bit;
 * - clean device, account suspended by a moderator: ban the device.
 * Bits are written only after a passed check, so a token sent without proof of this device
 * can never ban or clear another device; reading a bit can only ever suspend the caller.
 */
async function applyBan(ports: CheckInPorts, userId: string, ban: DeviceBanBit, canWrite: boolean): Promise<boolean> {
  const state = await ports.banState(userId);
  if (!state) return false;
  if (banIsCurrent(ban, ports.now(), ports.config.banMaxAgeMonths)) {
    if (state.exempt) {
      if (canWrite) await ban.set(false);
      return false;
    }
    return !state.isSuspended && (await ports.suspendForBan(userId));
  }
  if (state.bansDevice && canWrite) await ban.set(true);
  return false;
}

export async function checkIn(ports: CheckInPorts, userId: string, body: unknown): Promise<Reply> {
  if (ports.mode === 'off') return { status: 200, body: { status: 'skipped' } };
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const platform = input.platform;
  const challenge = str(input.challenge, 128);
  if ((platform !== 'ios' && platform !== 'android') || !challenge) return { status: 400, body: { error: 'bad_request' } };
  if (!(await ports.consumeChallenge(userId, challenge))) return { status: 400, body: { error: 'challenge_invalid' } };

  const outcome = platform === 'ios' ? await checkIos(ports, userId, input, challenge) : await checkAndroid(ports, input, challenge);
  if (outcome.status === 400 || outcome.status === 503) return { status: outcome.status, body: { error: outcome.verdict } };

  await ports.recordCheck(userId, platform, outcome.passed, outcome.verdict);
  if (!outcome.passed) ports.log('device check failed', { platform, verdict: outcome.verdict });

  let suspended = false;
  if (outcome.ban) {
    suspended = await applyBan(ports, userId, outcome.ban, outcome.passed).catch((e) => {
      ports.log('device ban update failed', String(e));
      return false;
    });
  }

  if (outcome.status === 409) return { status: 409, body: { error: outcome.verdict } };
  if (suspended) return { status: 200, body: { status: 'suspended' } };
  if (!outcome.passed && ports.mode === 'enforce') return { status: 403, body: { error: outcome.verdict } };
  return { status: 200, body: { status: outcome.passed ? 'ok' : 'unverified' } };
}
