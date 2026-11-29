# Google Maps setup

The map (`src/features/map`) uses Google Maps on both iOS and Android through `react-native-maps`
with `PROVIDER_GOOGLE`. Each platform needs its own API key. Keys are never committed: they come
from EAS environment variables at build time (`app.config.ts`). A build without a platform's key
hides the Map link on that platform, and the rest of the app works as before.

## 1. Google Cloud project (owner: Iryna)

1. Create a project at https://console.cloud.google.com (e.g. `boston-home`).
2. **Billing → link a billing account.** Google requires one for the Maps SDKs, even within the
   free usage. Check the current prices at https://mapsplatform.google.com/pricing before launch.
   At the time of writing, loading the map in the native mobile SDKs has no per-load charge. The
   app doesn't call any paid web service (Places, Geocoding, Directions).
3. **APIs & Services → Library**: enable **Maps SDK for iOS** and **Maps SDK for Android**.
4. **Billing → Budgets & alerts**: set a small monthly budget (e.g. 10 EUR) with email alerts, so
   unexpected usage (a leaked key) is noticed at once.

## 2. Two restricted keys

Create the keys in **APIs & Services → Credentials → Create credentials → API key**, then edit
each one:

| Key | Application restriction | API restriction |
| --- | --- | --- |
| iOS | iOS apps, bundle ID `app.bostonhome` | Maps SDK for iOS only |
| Android | Android apps, package `app.bostonhome` and the SHA-1 of the signing key | Maps SDK for Android only |

For Android, add the SHA-1 of every key that signs the app:
- `eas credentials -p android` shows the upload key's SHA-1.
- With Play App Signing, also add the **app signing key** SHA-1 from Play Console → Test and
  release → App integrity.

Without the right SHA-1, the map is a grey grid with a Google logo.

## 3. EAS environment variables

```bash
eas env:create --name GOOGLE_MAPS_IOS_API_KEY --value <ios key> \
  --environment production --environment preview --visibility sensitive
eas env:create --name GOOGLE_MAPS_ANDROID_API_KEY --value <android key> \
  --environment production --environment preview --visibility sensitive
```

For a local development build, put the same two variables in `.env.local` (git-ignored) and run
`npx expo prebuild --clean` before `npx expo run:ios` / `run:android`.

Check what a build will get:

```bash
GOOGLE_MAPS_IOS_API_KEY=x GOOGLE_MAPS_ANDROID_API_KEY=y npx expo config --type public | grep -A3 react-native-maps
```

The keys end up inside the app binary. That is normal for mobile Maps keys, which is why the
restrictions above matter.

## 4. Privacy policy

Google (Google Ireland Ltd. in the EU) receives the device's IP address and the map area that's
shown, in order to serve map tiles. The app sends Google no listing data: markers are drawn on
the device from the approximate points our server returns. Name Google Maps as a processor in the
privacy policy (#4) and link its terms: https://cloud.google.com/maps-platform/terms.

## 5. Release check

On a real iPhone and Android phone with a store-signed build, check that:
- the map draws tiles
- markers and groups appear
- tapping a group zooms in
