import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Whether this build can draw the map: iOS uses Apple Maps; Android needs the Google Maps key
 * that `app.config.ts` adds at build time; the web has no map. Without it the Map link is hidden.
 */
export function mapAvailable(
  os: string = Platform.OS,
  extra: Record<string, unknown> | undefined = Constants.expoConfig?.extra,
): boolean {
  if (os === 'ios') return true;
  if (os === 'android') return extra?.androidMapsEnabled === true;
  return false;
}
