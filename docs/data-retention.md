# Data retention

Migration `20261223000000_data_retention.sql` and the `retention-cleanup` Edge Function handle retention. The periods are set in `app_settings`.

- **Ended requests:** `minimize_ended_requests()` runs daily. 30 days after a request was declined, expired or withdrawn, it clears the message. The row stays as the record that the two women dealt with each other, because blocking, the "met before" check and the immediate suspension after a serious report rely on it. A request that an open or reviewing report points at (directly or through its meeting) is left untouched as evidence.
- **Activity tracking:** the app calls `touch_activity()` when she signs in and when it comes to the foreground, at most hourly. This updates `profiles.last_active_at`. Existing accounts start counting from the migration.
- **Inactivity warning:** after 12 months without activity, `warn_inactive_accounts()` adds a row to `inactivity_warnings`. The row has no deletion date yet: it is the queue the transactional emails (T29) send the warning email from.
- **Grace period:** the sender reads `inactivity_notices_due()` (each row has the earliest deletion date the email may name) and, once the email really went out, calls `mark_inactivity_notified(user, 'email')`. That records `notified_at` and sets the deletion date 6 months later (`retention_grace_days`). Push can mark it the same way with `'push'`. An account that was never reached is never deleted. If she opens the app before the date, the warning is cancelled and the app tells her the account is kept and how the rule works.
- **Account deletion:** once the grace period ran out, `retention-cleanup` lists `inactive_accounts_due()`. It re-checks each account with `is_due_for_deletion()`, deletes her photos and then the auth user, which cascades to her data like "Delete account". Unused credits, purchased ones included, are lost; the Terms say so.
- **Accounts on hold** (`retention_hold()`) are never warned or deleted: suspended accounts, accounts with an open or reviewing report filed by or about them, and moderators in `admin_users`.

Setup:

```bash
supabase secrets set RETENTION_CLEANUP_SECRET=<random>
supabase functions deploy retention-cleanup --no-verify-jwt
```

Then store the Vault secret the cron job reads: `select vault.create_secret('<same random>', 'retention_cleanup_secret');` (`project_url` is shared with video-cleanup). Until T29 sends the warning emails, no account is deleted for inactivity.
