# Security principles

Rules that hold across the app. Feature-specific rules are in the other files in `docs/`.

- **Minimal data.** Pseudonym, photos, age band, approximate city. No phone numbers, documents or birthdates. Sign in with Apple requests neither name nor email; Google and email-code sign-in keep the email in Supabase Auth only, never shown to other members.
- **Row Level Security on every table.** Clients get only the columns they need. Verification status, suspension, credits, and request and meeting states change only through server functions or the service role.
- **Location permission.** Foreground only and approximate: Android's precise and background location permissions (and `SYSTEM_ALERT_WINDOW`) are blocked in `app.json`.
- **Photos.** Re-encoded before upload (which strips EXIF/GPS) and kept in private buckets, served through links that expire after 5 minutes.
