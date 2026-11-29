// Native adapters for the device check-in: @expo/app-integrity (App Attest, Play Integrity),
// the local DeviceCheck module, the Keychain and the Edge Functions.
import * as AppIntegrity from '@expo/app-integrity';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { deviceCheckToken } from '../../../modules/device-check';

import { checkInDevice, type DevicePorts, type Reply } from './domain/check-in';

const KEY_ID = 'device.appAttestKeyId';
const keychain = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** Reads the status and JSON body of a function call, also when it failed with an HTTP error. */
export async function callFunction(name: string, body?: Record<string, unknown>): Promise<Reply> {
  const { data, error } = await supabase.functions.invoke(name, {
    method: 'POST',
    body: body ?? {},
  });
  if (!error) return { status: 200, body: (data ?? {}) as Record<string, unknown> };
  const response = (error as { context?: { status?: number; json?: () => Promise<unknown> } }).context;
  const parsed = await response?.json?.().catch(() => ({}));
  return {
    status: response?.status ?? 0,
    body: (parsed ?? {}) as Record<string, unknown>,
  };
}

export function createDevicePorts(os: string): DevicePorts {
  let prepared: Promise<void> | null = null;
  return {
    platform: os === 'ios' ? 'ios' : os === 'android' ? 'android' : 'other',
    call: callFunction,
    ios: {
      isSupported: os === 'ios' && AppIntegrity.isSupported,
      generateKey: () => AppIntegrity.generateKeyAsync(),
      attestKey: (keyId, challenge) => AppIntegrity.attestKeyAsync(keyId, challenge),
      generateAssertion: (keyId, challenge) => AppIntegrity.generateAssertionAsync(keyId, challenge),
      deviceToken: deviceCheckToken,
      sha256Hex: (text) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text),
    },
    android: {
      prepare: () => {
        const project = process.env.EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER;
        if (!project) return Promise.reject(new Error('EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER is not set'));
        // The provider is prepared once per launch; a failure is retried next time.
        prepared ??= AppIntegrity.prepareIntegrityTokenProviderAsync(project).catch((e) => {
          prepared = null;
          throw e;
        });
        return prepared;
      },
      requestToken: (requestHash) => AppIntegrity.requestIntegrityCheckAsync(requestHash),
    },
    keyStore: {
      get: () => SecureStore.getItemAsync(KEY_ID, keychain),
      set: (keyId) => SecureStore.setItemAsync(KEY_ID, keyId, keychain),
      remove: () => SecureStore.deleteItemAsync(KEY_ID, keychain),
    },
  };
}

const devicePorts = createDevicePorts(Platform.OS);

export const checkInThisDevice = () => checkInDevice(devicePorts);
