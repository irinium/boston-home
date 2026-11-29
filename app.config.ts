import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json at build time. The map uses Google Maps on iOS and Android. Its keys come from
 * the EAS environment variables GOOGLE_MAPS_IOS_API_KEY and GOOGLE_MAPS_ANDROID_API_KEY (each
 * restricted to its platform and app.bostonhome) and are never committed. A platform built
 * without its key hides the map. Setup: docs/google-maps.md.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const mapsProps = {
    ...(iosKey ? { iosGoogleMapsApiKey: iosKey } : {}),
    ...(androidKey ? { androidGoogleMapsApiKey: androidKey } : {}),
  };
  return {
    ...config,
    name: config.name ?? 'Boston Home',
    slug: config.slug ?? 'boston-home',
    plugins: (config.plugins ?? []).map((plugin) =>
      plugin === 'react-native-maps' && (iosKey || androidKey) ? ['react-native-maps', mapsProps] : plugin,
    ),
    extra: { ...config.extra, iosMapsEnabled: Boolean(iosKey), androidMapsEnabled: Boolean(androidKey) },
  };
};
