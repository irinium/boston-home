# Sign-in

Three ways in, none of them asks for a phone number or documents: Sign in with Apple (iPhone), Google, and a one-time code by email. Accounts with the same verified email are linked by Supabase Auth.

- **Google** runs in the system browser with the PKCE flow (`supabase.auth.signInWithOAuth` + `expo-web-browser`), so the app never handles a Google token or password. Only `openid email` is requested. The browser returns to `bostonhome://auth-callback`.
- **Email code.** `signInWithOtp` sends an 8-digit code, `verifyOtp` checks it. The app waits 60 s before another code can be requested for the same address (a corrected address is sent at once) and stops after 5 wrong codes per code. These are conveniences: the real limits are on the server (below).
- **Code layout.** `src/features/auth/domain` holds the rules (email and code checks, cooldown, error mapping, the OAuth callback) and is unit-tested; `supabase-auth.ts` is the adapter.

Setup in the Supabase dashboard (Authentication):

- **Providers → Google**: enable it with the Web client id and secret from Google Cloud (OAuth consent screen with the `openid` and `email` scopes only).
- **URL configuration → Redirect URLs**: add `bostonhome://auth-callback` (and `exp://**` for development builds).
- **Providers → Email**: keep "Confirm email" on; set the OTP length to 8 and the expiry to 300 s.
- **Email templates → Magic link**: show the code (`{{ .Token }}`) instead of the link, so the email works on any device.
- **Rate limits** (the server-side OTP limits): token verifications 30 per 5 minutes per IP, plus the built-in 60 s per address between emails. The email limit is per project, not per person: with the built-in sender (a few emails an hour) one script can use it up and block email sign-in for everyone. Before launch:
  - **Custom SMTP** (Authentication → SMTP Settings, e.g. Postmark or Amazon SES), then raise "emails sent" to what the sender allows (hundreds per hour).
  - **CAPTCHA** (Authentication → Attack Protection, hCaptcha or Cloudflare Turnstile). Once it is on, `signInWithOtp` requires a `captchaToken`; the app does not show a CAPTCHA widget yet, so email sign-in must not be switched on in production before that widget ships. The app hides the email form unless `EXPO_PUBLIC_EMAIL_SIGN_IN=true`, and the Email provider stays disabled in the production project until then.
  - **Why 8 digits and 5 minutes.** Supabase has no per-account cap on wrong codes (the 5 tries are client-side). With 10^8 codes, 30 tries per 5 minutes per IP and a 5-minute expiry, the chance of guessing one code from one IP is about 3 in 10 million; spread across many IPs it stays small, and CAPTCHA closes the rest.
