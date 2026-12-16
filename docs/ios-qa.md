# iOS QA in the simulator

`.github/workflows/qa-ios.yml` walks through the app step by step in the iOS Simulator with [Maestro](https://maestro.dev) and takes a screenshot at every step. It runs on a GitHub macOS runner (free for this public repository), so no Xcode is needed on a laptop. Start it by hand: Actions → QA iOS → Run workflow, with the URL of an EAS simulator build.

## What it checks

| Flow | Steps |
|---|---|
| `01-guest` | welcome screen and its three photo cards, listings, filters (Reset, Show), a listing |
| `02-sign-in` | email, CAPTCHA, Send code, the code, signed in |
| `03-onboarding` | community rules, profile name |
| `04-listing` | her listing: title, texts, country picked by name, city, Save draft |
| `05-request` | another member's listing, a request, the Sent tab |
| `06-language-and-sign-out` | Ukrainian and back, Sign out |

The flows run in this order (`qa/ios/flows/config.yaml`), each starting where the previous one left the app. Screenshots, the JUnit report and Maestro's debug output are in the run's artifact `qa-ios`; the run summary lists them.

## Backend and the QA account

The simulator build (`eas.json` profile `simulator`) talks to the **test** Supabase project, never production. The run uses one QA account (`QA_EMAIL`, by default `delivered@resend.dev`, Resend's test address that accepts and discards mail). It is deleted with all its data before and after every run (`qa/ios/scripts/reset-qa-account.sh`), so each run starts as a new member. Its request goes to a member of the test project.

No mailbox is read: after the app asks for a code, the flow gets a fresh one from the test project's Auth admin API (`qa/ios/scripts/otp.js`). Both scripts refuse any project other than the test one.

## One-time setup

1. **Email in the test project.** The app's Send code must succeed, so the test project needs custom SMTP (Authentication → SMTP Settings, for example Resend with the verified sending domain). The built-in sender delivers only to the project's team.
2. **GitHub environment `qa-ios`** with the secret `TEST_SUPABASE_SECRET_KEY` (the test project's secret key). The workflow runs only by hand from this repository, so forks never get it.
3. Optional: the repository variable `QA_EMAIL` to use another QA address (`qa…@boston-home.com` or `…@resend.dev`).

## A run

```bash
npx eas-cli@latest build --platform ios --profile simulator    # note the build id
npx eas-cli@latest build:view <id> --json | jq -r .artifacts.buildUrl
gh workflow run qa-ios.yml -f app_url=<that URL>
```

To add a step, edit a flow in `qa/ios/flows`; texts are the English ones from `src/i18n` (the simulator runs in English). Maestro is pinned by `MAESTRO_VERSION` in the workflow.
