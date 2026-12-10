# TestFlight builds

`scripts/testflight.sh` builds the iOS app from the working tree, as it is, and uploads it to App Store Connect for TestFlight. It uses the `testflight` profile in `eas.json`, which points the app at the test Supabase project (`boston-home-test`), never production. The `simulator` profile makes the same app for the iOS Simulator and Appetize.

Run it in an ordinary terminal, because EAS asks for the Apple ID, its 2FA code and, the first time, to create the distribution certificate, the provisioning profile, the push notifications key and the app in App Store Connect:

```bash
sh scripts/testflight.sh
```

The build number increases on every build (`autoIncrement`, `appVersionSource: remote`). When Apple has processed the build, add testers under TestFlight → Internal Testing in App Store Connect; they install it from the TestFlight app.

Pushes reach a TestFlight build only after the `notify` function is set up on the test project (docs/push-notifications.md).
