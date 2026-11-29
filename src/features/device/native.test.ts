import * as AppIntegrity from '@expo/app-integrity';
import * as SecureStore from 'expo-secure-store';

import { supabase } from '@/lib/supabase';

import { callFunction, checkInThisDevice, createDevicePorts } from './native';

jest.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));
jest.mock('@expo/app-integrity', () => ({
  isSupported: true,
  generateKeyAsync: jest.fn(async () => 'k'),
  attestKeyAsync: jest.fn(async () => 'att'),
  generateAssertionAsync: jest.fn(async () => 'as'),
  prepareIntegrityTokenProviderAsync: jest.fn(async () => {}),
  requestIntegrityCheckAsync: jest.fn(async () => 'tok'),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_a: string, t: string) => `hex:${t}`),
}));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: jest.fn(async () => 'stored'),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('../../../modules/device-check', () => ({ deviceCheckToken: jest.fn(async () => 'dt') }));

const invoke = supabase.functions.invoke as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('callFunction', () => {
  it('returns the body of a successful call', async () => {
    invoke.mockResolvedValue({ data: { challenge: 'c' }, error: null });
    expect(await callFunction('device-challenge')).toEqual({ status: 200, body: { challenge: 'c' } });
    expect(invoke).toHaveBeenCalledWith('device-challenge', { method: 'POST', body: {} });
    invoke.mockResolvedValue({ data: null, error: null });
    expect(await callFunction('device-challenge')).toEqual({ status: 200, body: {} });
  });

  it('reads the status and body of an HTTP error', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 409, json: async () => ({ error: 'key_unknown' }) } } });
    expect(await callFunction('device-check-in', { a: 1 })).toEqual({ status: 409, body: { error: 'key_unknown' } });
    invoke.mockResolvedValue({ data: null, error: { context: { status: 500, json: async () => Promise.reject(new Error('html')) } } });
    expect(await callFunction('device-check-in')).toEqual({ status: 500, body: {} });
    invoke.mockResolvedValue({ data: null, error: new Error('network') });
    expect(await callFunction('device-check-in')).toEqual({ status: 0, body: {} });
  });
});

describe('devicePorts', () => {
  it('wires iOS to App Attest, DeviceCheck and the Keychain', async () => {
    const devicePorts = createDevicePorts('ios');
    expect(devicePorts.platform).toBe('ios');
    expect(devicePorts.ios.isSupported).toBe(true);
    expect(await devicePorts.ios.generateKey()).toBe('k');
    expect(await devicePorts.ios.attestKey('k', 'c')).toBe('att');
    expect(AppIntegrity.attestKeyAsync).toHaveBeenCalledWith('k', 'c');
    expect(await devicePorts.ios.generateAssertion('k', 'c')).toBe('as');
    expect(await devicePorts.ios.deviceToken()).toBe('dt');
    expect(await devicePorts.ios.sha256Hex('dt')).toBe('hex:dt');
    expect(await devicePorts.keyStore.get()).toBe('stored');
    await devicePorts.keyStore.set('k');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('device.appAttestKeyId', 'k', { keychainAccessible: 'afu' });
    await devicePorts.keyStore.remove();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalled();
  });

  it('prepares Play Integrity once per launch and retries after a failure', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER = '123';
    const devicePorts = createDevicePorts('android');
    expect(devicePorts.platform).toBe('android');
    expect(devicePorts.ios.isSupported).toBe(false);
    (AppIntegrity.prepareIntegrityTokenProviderAsync as jest.Mock).mockRejectedValueOnce(new Error('play services'));
    await expect(devicePorts.android.prepare()).rejects.toThrow('play services');
    await devicePorts.android.prepare();
    await devicePorts.android.prepare();
    expect(AppIntegrity.prepareIntegrityTokenProviderAsync).toHaveBeenCalledTimes(2);
    expect(AppIntegrity.prepareIntegrityTokenProviderAsync).toHaveBeenCalledWith('123');
    expect(await devicePorts.android.requestToken('c')).toBe('tok');
  });

  it('needs the Cloud project number on Android', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER;
    await expect(createDevicePorts('android').android.prepare()).rejects.toThrow('EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER');
  });

  it('reports web as unsupported', async () => {
    expect(createDevicePorts('web').platform).toBe('other');
    // Jest runs as iOS: the check-in starts by asking for a challenge.
    invoke.mockResolvedValue({ data: { status: 'skipped' }, error: null });
    expect(await checkInThisDevice()).toBe('skipped');
  });
});
