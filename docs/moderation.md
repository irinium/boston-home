# Moderation

Moderators use the separate web panel in `admin/`, with staff accounts (rows in `admin_users`), an emailed code and a TOTP second factor. Each `admin_*` RPC requires an unsuspended admin with an `aal2` session, refuses self-moderation, and writes the action with its reason to the append-only `moderation_log`. Unsuspending never removes blocks, and a hidden listing cannot be deleted by its owner. See [admin/README.md](../admin/README.md).

## Photo moderation

New photos wait in a review queue before other members see them, and duplicates across accounts are flagged by perceptual hash. Deploy the hasher with `supabase functions deploy photo-hash --no-verify-jwt`, set its secret with `supabase secrets set PHOTO_HASH_SECRET=<random>`, and store the same value in Vault: `select vault.create_secret('<same random>', 'photo_hash_secret');`. Monitor `select count(*) from photo_reviews where status = 'pending' and phash is null and hash_attempts = 0 and created_at < now() - interval '10 minutes'`: above 0 means the hasher is not running.
