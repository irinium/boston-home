# TestFlight builds

`scripts/testflight.sh` builds the iOS app from the working tree, as it is, and uploads it to App Store Connect for TestFlight. It uses the `testflight` profile in `eas.json`, which points the app at the test Supabase project (`boston-home-test`), never production. The `simulator` profile makes the same app for the iOS Simulator and Appetize.

Run it in an ordinary terminal, because EAS asks for the Apple ID, its 2FA code and, the first time, to create the distribution certificate, the provisioning profile, the push notifications key and the app in App Store Connect:

```bash
sh scripts/testflight.sh
```

The build number increases on every build (`autoIncrement`, `appVersionSource: remote`). When Apple has processed the build, add testers under TestFlight → Internal Testing in App Store Connect; they install it from the TestFlight app.

Pushes reach a TestFlight build only after the `notify` function is set up on the test project (docs/push-notifications.md).

## When the EAS Free plan has no iOS builds left

The Free plan includes a few cloud iOS builds a month. Without them, build on a GitHub macOS runner instead (free for this public repository); the `iOS build` workflow (`.github/workflows/ios-build.yml`) runs `eas build --local` with the same profile, the signing credentials stored on EAS and the remote build number.

It runs on the `xcode-27` runner image and picks its newest released Xcode 27 (no betas or release candidates), so the app is built with the iOS 27 SDK that App Store Connect requires for uploads from April 2027 (warning 90725 with an older SDK). Expo SDK 58 is built for iOS 27. When the next Xcode is required, change `runs-on` and the `Xcode_27*` pattern in the workflow together.

One-time setup: create an Expo access token (expo.dev → Account settings → Access tokens), copy it, and store it in the `ios-build` environment:

```bash
gh api -X PUT repos/irinium/boston-home/environments/ios-build >/dev/null && pbpaste | gh secret set EXPO_TOKEN --env ios-build -R irinium/boston-home
```

Each build: start the workflow, download the `.ipa` when it finishes (the artifact is kept 3 days) and submit it from a clone of the repository:

```bash
gh workflow run ios-build.yml -R irinium/boston-home -f profile=testflight
gh run download <run id> -R irinium/boston-home -n ios-ipa -D /tmp/boston-ipa
npx eas-cli@latest submit -p ios --profile testflight --path /tmp/boston-ipa/boston-home.ipa
```
