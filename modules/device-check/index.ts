// A tiny local Expo module: Apple's DCDevice token for DeviceCheck device bans.
// Elsewhere (Android, web, Expo Go, simulators) there is no token and it resolves to null.
import { requireOptionalNativeModule } from 'expo';

type DeviceCheckNative = { isSupported: boolean; generateTokenAsync(): Promise<string> };

const native = requireOptionalNativeModule<DeviceCheckNative>('BostonDeviceCheck');

export async function deviceCheckToken(): Promise<string | null> {
  if (!native?.isSupported) return null;
  return native.generateTokenAsync();
}
