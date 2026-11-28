# Device integrity and bans

Bots and banned people should not get back in with a script, a modified app or a new account. After sign-in the app checks the device in (`src/features/device`, wired in `AuthProvider`):

1. `device-challenge` returns a one-time challenge (64 hex digits, valid 5 minutes, usable once, bound to the account).
2. `device-check-in` verifies it:
   - **iOS: App Attest.** The first check-in sends an attestation of a new Secure Enclave key; the server checks the certificate chain up to the pinned Apple App Attestation root, the nonce, the app id (`<team id>.<bundle id>`), the key id and the environment, and stores only the public key. Later check-ins send an assertion signed by that key; its counter must grow, so an assertion cannot be replayed. If the server does not know the key (409 `key_unknown`), the app attests a new one. A key already registered to another account is refused (`key_conflict`) and, when duplicate-account detection (T30) is installed, links the two accounts as `same_device` for moderators. The verifier (`_shared/app-attest.ts`, with small strict DER and CBOR readers) is tested against real Apple attestations.
   - **Android: Play Integrity.** The challenge is the request hash. The server decodes the token at Google and requires our package, the same challenge, a token at most 10 minutes old, `PLAY_RECOGNIZED` and `MEETS_DEVICE_INTEGRITY`.
3. **Device bans.** An account suspended by a moderator marks its device: DeviceCheck bit 0 at Apple (token from the local module `modules/device-check`), Play device recall `bitFirst` at Google. Any account that checks in from a marked device is suspended with reason `device ban`, so a reinstall or a new account does not get around a ban. The bits are kept by Apple and Google per device; this project stores no device identifier and nothing about the person.
   - **Which suspensions** (`suspension_bans_device`): moderator suspensions only. Automatic ones (`auto: report ...`, before anyone has looked) and `device ban` suspensions do not mark a device.
   - **Expiry:** a bit written more than `DEVICE_BAN_MAX_AGE_MONTHS` months ago (default 12) no longer counts, since phones change hands. Apple and Google report the month of the last write.
   - **Lifting:** lifting a suspension (any path, including `admin_unsuspend_account`) adds the account to `device_ban_exemptions` in the same update. While it is there, her device never suspends her again, and her next passed check-in clears the bit. A new suspension removes the exemption.
   - **iOS binding:** with DeviceCheck configured, the token is required and the App Attest key signs `<challenge>.<sha256(token)>`, so the token cannot be left out or swapped. Bits are written only after a passed check, so a token without proof of the device can neither ban nor clear another device.
4. **Rate limits** (`_shared/device-guard.ts`, `hit_rate_limit`): per user and function, a fixed window in Postgres. `meeting-join` 30 per 10 minutes, `delete-account` 5 per hour, the two device functions 30 per hour each; over the limit the answer is 429 `rate_limited`. If the counter store is down, requests pass and the failure is logged.

`INTEGRITY_MODE` switches all of this: `off` (default; no checks, nothing blocks), `report` (checks run and are recorded in `device_checks`, failures only logged), `enforce` (a failed check answers 403, and `meeting-join` needs a passed check from the last 24 hours, 403 `device_check_required`). `delete-account` is never blocked by integrity, only rate-limited. Roll out as `report` first and watch `device_checks` for false failures.

Setup:

```bash
supabase secrets set INTEGRITY_MODE=report APPLE_TEAM_ID=... IOS_BUNDLE_ID=app.bostonhome \
  DEVICECHECK_KEY_ID=... DEVICECHECK_PRIVATE_KEY="$(cat AuthKey_XXXX.p8)" \
  ANDROID_PACKAGE_NAME=app.bostonhome PLAY_INTEGRITY_SERVICE_ACCOUNT="$(cat service-account.json)"
supabase functions deploy device-challenge
supabase functions deploy device-check-in
```

- `DEVICE_BAN_MAX_AGE_MONTHS` (default 12): how long a device ban counts.
- `APP_ATTEST_ALLOW_DEVELOPMENT=true` accepts development-environment keys (debug builds); leave it unset in production. `app.json` sets the App Attest entitlement to `production`.
- `DEVICECHECK_API_URL` (default `https://api.devicecheck.apple.com/v1`; development builds use `https://api.development.devicecheck.apple.com/v1`), `PLAY_INTEGRITY_API_URL` (default `https://playintegrity.googleapis.com/v1`) and `GOOGLE_OAUTH_TOKEN_URL` (default `https://oauth2.googleapis.com/token`) override the service hosts, for staging or fakes.
- The app needs `EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER` (the Google Cloud project linked in Play Console → App integrity). The service account needs the Play Integrity API enabled in that project.
- Without the DeviceCheck key or the Play service account, the checks still run but no device bans are read or written on that platform (Android check-ins answer 503 without the service account).
- App Attest and DeviceCheck need a development build on a real iPhone; simulators and Expo Go answer `unsupported` and are not checked.
