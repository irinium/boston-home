# Statement of reasons (moderation notices)

When her account is suspended or her listing is hidden, a member is told why (EU Digital Services Act, art. 17): what was restricted and how far, the rule the decision rests on, the facts, whether it was decided automatically, and how to contest it.

**Database** (`20270221000000_moderation_notices.sql`). `moderation_notices` has one row per restriction. Triggers write it from the restriction itself, so every path leaves one: a moderator (`admin_suspend_account`, `admin_hide_listing`), an automatic suspension after a serious report (the rule comes from the report reason, `automated`), and a device ban (`banned_device`, `automated`). The two admin RPCs take the rule (`p_ground`) and the facts written for her (`p_statement`, up to 1000 characters), checked by `require_notice`; called with two arguments they still work, with the rule `other`. Lifting the restriction stamps `lifted_at`. The table is closed to clients; she reads her own notices through `my_moderation_notices()` (in force, and lifted ones for 30 days). The internal `suspended_reason` and the moderation log stay internal. The notices are part of the data export.

**App.** `src/features/moderation-notices` adds a section at the top of My profile (`account-sections`, order 5) with one card per notice. It shows nothing when she has none.

**Admin panel.** Suspending and hiding ask for the rule and the text the member sees, next to the internal reason. The text describes what she did and never names or hints at who reported her.

**Emails** stay neutral (no reason in an inbox), but the suspension email and the hide email (`listing_paused` with `hidden: true`) say the reason and how to contest it are in the app.

To add a rule: add it to the `ground` check and `require_notice` in a migration, to `GROUNDS` in `admin/src/domain/memberNotice.ts` with its admin texts, and to `moderationNotices.grounds` in `src/i18n/moderation-notices.ts`. The app shows "a breach of the Terms of Use" for a rule it does not know yet.

## Explaining a restriction already in force

An automatic suspension (serious reports, a device ban) and any restriction older than this feature start without facts. In the admin panel a moderator opens the account and uses **Explain the suspension to her** or **Explain the hidden listing to her**: a reason for the log, the rule and the facts. `admin_explain_suspension` / `admin_explain_hidden_listing` update the open notice and stamp `reviewed_at`; the restriction itself does not change and no email goes out. The member's card then also says when a moderator reviewed the decision.
