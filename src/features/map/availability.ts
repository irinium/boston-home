import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Whether this build can draw the map. Both platforms use Google Maps and need the key that
 * `app.config.ts` adds at build time; the web has no map. Without it the Map link is hidden.
 */
export function mapAvailable(
  os: string = Platform.OS,
  extra: Record<string, unknown> | undefined = Constants.expoConfig?.extra,
): boolean {
  if (os === 'ios') return extra?.iosMapsEnabled === true;
  if (os === 'android') return extra?.androidMapsEnabled === true;
  return false;
}
