# Sign-in

Three ways in, none of them asks for a phone number or documents: Sign in with Apple (iPhone), Google, and a one-time code by email. Accounts with the same verified email are linked by Supabase Auth.

- **Google** runs in the system browser with the PKCE flow (`supabase.auth.signInWithOAuth` + `expo-web-browser`), so the app never handles a Google token or password. Only `openid email` is requested. The browser returns to `bostonhome://auth-callback`.
- **Email code.** `signInWithOtp` sends an 8-digit code, `verifyOtp` checks it. The app waits 60 s before another code can be requested for the same address (a corrected address is sent at once) and stops after 5 wrong codes per code. These are conveniences: the real limits are on the server (below).
- **CAPTCHA before every code.** The email form shows a Cloudflare Turnstile (default) or hCaptcha widget in a WebView (`react-native-webview`); its token goes to `signInWithOtp` as `captchaToken`, and Supabase Auth checks it before sending anything. A token is used once, so a new code needs a new check. The WebView keeps nothing between sessions and refuses any navigation away from the widget. Builds without a site key do not show email sign-in at all.
- **Local test accounts.** Development builds against a local Supabase also show an email and password form for the accounts in `supabase/seed.sql`. It needs `__DEV__`, `EXPO_PUBLIC_DEV_PASSWORD_SIGN_IN=true` and a local Supabase URL together, so store builds never have it ([local-stack.md](local-stack.md)).
- **Code layout.** `src/features/auth/domain` holds the rules (email and code checks, cooldown, error mapping, the OAuth callback, the CAPTCHA page and its messages) and is unit-tested; `supabase-auth.ts` and `captcha-widget.tsx` are the adapters.

Setup in the Supabase dashboard (Authentication):

- **Providers → Google**: enable it with the Web client id and secret from Google Cloud (OAuth consent screen with the `openid` and `email` scopes only).
- **URL configuration → Redirect URLs**: add `bostonhome://auth-callback` (and `exp://**` for development builds).
- **Providers → Email**: keep "Confirm email" on; set the OTP length to 8 and the expiry to 300 s.
- **Email templates → Magic link**: show the code (`{{ .Token }}`) instead of the link, so the email works on any device.
- **Rate limits** (the server-side OTP limits): token verifications 30 per 5 minutes per IP, plus the built-in 60 s per address between emails. The email limit is per project, not per person: with the built-in sender (a few emails an hour) one script can use it up and block email sign-in for everyone. Before launch:
  - **Custom SMTP** (Authentication → SMTP Settings, e.g. Postmark or Amazon SES), then raise "emails sent" to what the sender allows (hundreds per hour).
  - **CAPTCHA** (below). Email sign-in is switched on together with it: the Email provider stays disabled until CAPTCHA protection is on.
  - **Why 8 digits and 5 minutes.** Supabase has no per-account cap on wrong codes (the 5 tries are client-side). With 10^8 codes, 30 tries per 5 minutes per IP and a 5-minute expiry, the chance of guessing one code from one IP is about 3 in 10 million; spread across many IPs it stays small, and CAPTCHA closes the rest.

CAPTCHA setup (needed for email sign-in):

1. Create a widget: Cloudflare dashboard → Turnstile → Add widget (mode "Managed"), or an hCaptcha site. Add the hostname of `EXPO_PUBLIC_CAPTCHA_ORIGIN` (for example `bostonhome.app`) to its allowed hostnames. The page is not fetched from there: the app serves it from memory under that origin, so any domain we own works.
2. Supabase → Authentication → Attack Protection → **Enable CAPTCHA protection**, pick the same provider and paste its **secret** key.
3. In the app build (`.env.local` or EAS environment variables):

```bash
EXPO_PUBLIC_CAPTCHA_PROVIDER=turnstile   # or hcaptcha
EXPO_PUBLIC_CAPTCHA_SITE_KEY=<site key>  # the public one; the secret stays in Supabase
EXPO_PUBLIC_CAPTCHA_ORIGIN=https://bostonhome.app
```

4. The privacy policy (`src/features/legal/content/privacy.ts`, section 5, uk and en) names Cloudflare Turnstile as a processor. If hCaptcha is chosen instead, replace that entry (what it receives, where, under which DPA) before release.
5. Turn on Providers → Email. `react-native-webview` is native, so this needs a new development or store build; Expo Go also works for a quick check.

For local tests, both providers have test keys that always pass: Turnstile site key `1x00000000000000000000AA` with secret `1x0000000000000000000000000000000AA`, hCaptcha `10000000-ffff-ffff-ffff-000000000001` with secret `0x0000000000000000000000000000000000000000`.
