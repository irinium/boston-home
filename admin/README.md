# Boston Home moderation panel

A small web app for moderators: the report queue, suspending and unsuspending accounts, hiding
listings, and the audit log. It talks to the same Supabase project as the mobile app, only through
the `admin_*` RPCs in `supabase/migrations/20261204000000_moderation.sql`.

## Running

```bash
cd admin
npm install
npm run dev
```

The panel talks to the hosted project set in `admin/.env`; put overrides in `admin/.env.local`.

Checks: `npm run typecheck`, `npm run lint`, `npm run test:coverage` (fails below 80%), `npm run build`.

## Adding a moderator

Moderators use **staff accounts**: a Supabase Auth user with that email and nothing else. The database
refuses to add an account with a member profile (name or photo), a listing or sent requests, and an
admin account can never get one. Create the user in the dashboard (Authentication, Add user), then in
the SQL editor (service role):

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'moderator@example.org';
```

Remove access with `delete from public.admin_users where user_id = ...`, or suspend the account from the
panel: a suspended admin loses access at once.

Supabase settings the panel needs:
- **Email OTP:** the email template must send the code (`{{ .Token }}`), not only a magic link.
- **MFA (TOTP) enabled** under Authentication, Multi-Factor. On first sign-in the panel shows a QR code
  to scan with an authenticator app; later sign-ins ask for its code. The admin RPCs check the JWT
  `aal` claim themselves, so a session without the second factor gets `not_admin` from the database.

## Rules

- Every admin RPC goes through `require_admin`: listed in `admin_users`, not suspended, and an `aal2`
  session. Otherwise it answers `not_admin`.
- Nobody moderates herself (`self_moderation`): not her own account, her listing or reports about her.
  One moderator can suspend another, which locks that moderator out of the panel.
- Every action needs a reason (3 to 500 characters) and is written to `moderation_log` in the same
  transaction. The log is append-only for every role; only the `admin_id` of an admin whose account was
  deleted becomes null.
- Unsuspending lifts the suspension only. Blocks that members created, including the automatic block
  a report adds, stay in place. A suspension closes the account's open requests, and a suspended
  account can never accept one.
- A hidden listing comes back **paused**, so its owner decides when to publish it again. While hidden,
  the owner can neither unhide nor delete it (so the same text cannot be posted again under a new id).
- A closed report only switches between resolved and dismissed; it never goes back to the queue.
- The queue comes from the database in triage order (serious reasons first, then oldest) across all
  pages. `public.is_serious_report_reason` is the single list of serious reasons, also used for
  automatic suspension.
- The panel never sees who filed a report, contact details or coordinates.

## Photo review

- Every new or replaced photo in `listing-photos` and `profile-photos` gets a `photo_reviews` row with
  status `pending`. Until a moderator approves it, only its owner and moderators (with an `aal2`
  session) can read the file; everyone else gets "not found", so the app shows it as unloadable.
  Photos that existed before this migration count as approved.
- Until her profile photo is approved she is not trusted (with the selfie check off): she cannot
  send requests or see other members' photos and coordinates. Only her own approved photo counts,
  and a listing or profile never shows a photo from another woman's folder.
- Photos cannot be overwritten in place (no client update policy on Storage; the app uploads every
  photo to a new path), so the file a moderator approves is the file members see.
- The `photo-hash` Edge Function runs every minute (pg_cron) and stores a 64-bit difference hash
  (dHash) of each pending photo. A photo whose hash is within 6 bits of a non-rejected photo of
  **another** account is flagged as a duplicate and comes first in the Photos tab, shown next to
  the match. A file that cannot be decoded is retried three times, then shown as unreadable.
- Approving needs no reason; rejecting needs one. A rejected photo is removed from the profile or
  listing that used it. Both decisions go to `moderation_log`.
- The panel loads photos through signed links that expire after 2 minutes.

## Suspicious behaviour

- Real signs of spam or fraud open a signal in the Signals tab (one per account and kind; repeats
  raise its count). Thresholds live in `behaviour_signal_settings`:
  - **very many requests at once:** more than 10 within an hour, or her whole daily request limit
    within an hour when that limit is lower (today 10 a day, 3 for accounts under 14 days);
  - **a new account mass-sending:** an account younger than 48 hours sending 3 requests within an hour;
  - **attempts to pass contact details:** 3 messages within 24 hours that the contact filter blocked;
  - **a link in the text:** a link in a request message (blocked by the filter) or in a listing;
  - **reports from several members:** 2 different members within 30 days.
- The same message to several women is not a signal on its own. When it comes with a burst, the
  card shows it as extra evidence.
- An open signal does not limit the account. Only **Confirm** limits her to 1 request a day for 30
  days; she only sees `rate_limited`. **Clear** closes the signal, and what happened up to that
  moment no longer counts for that kind. Both need a reason and are logged. Nothing is suspended
  automatically; suspending stays a separate action in the account panel.
- Signals store counts and the latest text when there is one, never the women who received the
  requests or who reported. Blocked messages are logged only as who and when. The audit log keeps only
  the counts of a decided signal, never its text, because the log outlives the account.

## Linked accounts

- Two accounts are linked into the Linked accounts tab when they share a near-identical photo
  (the photo hash, within 6 bits), the same listing description (80 characters or more, ignoring
  case and punctuation), or the same attested device. The device link is recorded by the device
  check-in Edge Function (T19) through `record_account_link(user, other, 'same_device')` when an App
  Attest key is already registered to another account.
- A link only flags: nobody is limited or suspended because of it. A link between a suspended and an
  active account is marked as possible ban evasion.
- **Same person** or **Not the same person** needs a reason and is logged for both accounts. A
  dismissed link stays dismissed when the same evidence comes again. Suspending stays a separate
  action in the account panel. Face de-duplication arrives with Didit (T15).

## Statistics

- Daily totals of product events (sign-ups, listings published, requests sent and accepted,
  meetings booked and met) for the last 7, 30 or 90 days, with a row per UTC day. They come from
  `admin_analytics`; database triggers count the events and no event is tied to an account.
  See [docs/product-analytics.md](../docs/product-analytics.md).

## Sign-in privacy and session

- The sign-in form gives the same answer for every address ("If this belongs to a moderator, a code is
  on its way"), so it cannot be used to find out whether someone has a Boston Home account.
- The session is kept in `sessionStorage` (closing the tab signs out) and the panel signs out after 30
  minutes without activity.
- The production build carries a strict Content-Security-Policy meta tag (scripts and styles from the
  panel only, network only to the Supabase project). The host must also send
  `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY` as headers.
- **Recommended for deployment:** put the panel behind an access restriction (an IP allow-list or an
  SSO proxy such as Cloudflare Access). A further step is to send codes from an Edge Function that
  checks `admin_users` first, so members never get sign-in emails from the panel's form.

## Code layout (clean architecture)

| Layer | Where | Depends on |
|---|---|---|
| Domain: entities, rules, validation | `src/domain` | nothing |
| Application: use cases and ports | `src/application` | domain |
| Infrastructure: Supabase adapters, payload schemas (zod) | `src/infrastructure` | application ports, domain |
| UI: React components | `src/ui` | application services via context |
| Composition root | `src/main.tsx` | everything, wires it together |

Tests use in-memory fakes of the ports (`test/fakes.ts`), so the use cases and screens run without a
network. Strings live in `src/i18n` (`uk.ts`, `en.ts`) under the `moderation` namespace.
