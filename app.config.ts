import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json at build time. The Google Maps key for Android comes from the EAS
 * environment variable GOOGLE_MAPS_ANDROID_API_KEY (restricted to app.bostonhome and the
 * signing SHA-1) and is never committed. Without it the Android build hides the map.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  return {
    ...config,
    name: config.name ?? 'Boston Home',
    slug: config.slug ?? 'boston-home',
    plugins: (config.plugins ?? []).map((plugin) =>
      plugin === 'react-native-maps' && androidKey ? ['react-native-maps', { androidGoogleMapsApiKey: androidKey }] : plugin,
    ),
    extra: { ...config.extra, androidMapsEnabled: Boolean(androidKey) },
  };
};
