# Work history log (append-only, one line per event)
2026-11-28 PR #1 merged: scaffold, DB, icon, unit tests
2026-11-28 PR #2 / #3 review fixes pushed, CI green
2026-11-28 Started workstreams: map, credits, push, moderation, export+legal; dashboard
2026-11-28 T8 done: gamified agent office page (board/office/), rebuild with board/office/build.py and republish the artifact
2026-11-28 PRs opened: #4 export+legal, #5 map, #6 moderation, #7 credits, #8 push
2026-11-28 Board moved to the `board` branch of the repo
2026-11-28 Rule added: bugs go to the owning agent while its PR is fresh, else a fresh agent
2026-11-28 #2: each meeting after the first costs the booker 1 credit, refunded on cancel before start (Iryna decision)
2026-11-28 #3: in-call contact exchange is users' own responsibility, safety warning before joining (Iryna decision)
2026-11-28 QA PR #8 @1153701: CI 4/4, DB 212/215 (repo suite 136/136, exploratory 76/79), API 18/18 (Node use case and adapter vs stub; local stack and Edge runtime blocked), WEB blocked, SIM blocked, FE jest 3/4 passed; bugs B1, B2, B3, B4 (T5)
2026-11-28 QA PR #4 @a67211e: CI 5/5, DB 12/13 (repo suite 105/105 checks, exploratory export checks), API 7/9 (Node harness of export-my-data vs stub; 1 failed, 1 not testable; local stack and Edge runtime blocked), WEB 2/3 (guest legal pages 24 combos, sign-in links; export on web failed), SIM blocked; bugs B5, B6 (T7)
2026-11-28 QA PR #5 @34be2d3: CI 4/4, DB 13/14 (repo suite 102/102, exploratory 12/13), API blocked (no Supabase CLI), WEB 7/8 (guest, not-trusted and trusted flows on stub backend), SIM blocked (no Xcode/Maestro); bugs B7, B8 (T3)
2026-11-28 QA PR #6 @bed1f88: CI 4/4, DB 7/13 cases passed (4 failed, 2 partly failed), API blocked, WEB 37/38 checks passed, SIM blocked; bugs B9, B10, B11, B13, B14, B15 (T6), B12 (T1)
2026-11-28 QA PR #7 @8a3b9cf: CI 4/4, DB 203/215 (repo suite 111/111, exploratory 51/52, races 40/40 plus grant-vs-revoke 0/10, upgrade 1/1), API 25/27 (Node use cases and adapters vs local store stub and real Postgres ledger; local stack and Edge runtime blocked), WEB blocked, SIM blocked; bugs B16, B17, B18, B19 (T4)
2026-11-28 E8 Architecture epic added: T9 interaction guard, T10 credit ledger API, T11 single source for meeting rules, T12 stack hygiene, T13 testable backend and E2E
2026-11-28 PR #2 merged (squash ec71834): filters, booking, paid repeat meetings, suspension and pause rules
2026-11-28 Assigned T9-T13 to the five workstreams; D1, D2 wait for Iryna
2026-11-28 Fixed duplicate T9-T13/E8 (kept the architecture epic). Bugs assigned to owning agents; B12 done in #2 (can_meet); B11 partly done in #2 (suspension ends requests), respond_to_request check left to main
2026-11-28 PR #3 merged (squash): video meetings, room closure, can_meet in join
2026-11-28 PR #9 opened: respond_to_request refuses accepting when can_meet is false (B11)
- 2026-11-28T19:39Z B1-B4 fixed on #8 (41be874), B5-B6 on #4 (360dcd1), status review
- 2026-11-28T19:39Z B16-B19 fixed on #7 (144bcbc), status review
- 2026-11-28T19:40Z B7-B8 fixed on #5 (bd018de), status review
- 2026-11-28T19:44Z B9, B10, B13-B15 fixed on #6 (3d82199), status review; all QA bugs have fixes in PRs
- 2026-11-28T19:45Z Rule added: only the reviewer merges PRs and resolves review threads
2026-11-28 Rule: only the reviewer resolves review threads; reviewer replies carry the **Reviewer:** marker, threads resolved without it are reopened
- 2026-11-28T19:48Z Epic E10 created: T14-T26 next features from the product plan
- 2026-11-28T19:48Z E10 owners: T24 moderation, T16 then T21 map, T14 then T23 legal, T17 push; T15 deferred
- 2026-11-28T19:48Z T25 to credits-agent
- 2026-11-28T19:53Z T16 review #10 (stacked on #5), T21 in progress
- 2026-11-28T19:56Z T21 review #12 (stacked on #10), T17 review #11
- 2026-11-28T19:57Z T24 review #13 (stacked on #6)
- 2026-11-28T20:01Z Rule added: branch names never contain "claude"
- 2026-11-28T20:03Z Rule added: no AI authorship in PRs, comments, commits, branches; #9 body cleaned
- 2026-11-28T20:03Z PRs reopened on clean branches: T17 #14, T16 #15, T24 #16, T21 #17 (replace #11, #10, #13, #12)
- 2026-11-28T20:05Z T14 review #18 (stacked on #4), T23 in progress
- 2026-11-28T20:07Z T25 review #19
- 2026-11-28T20:09Z T23 review #20; queued: T22 legal, T18 moderation, T20 map, T19 credits, T26 push
- 2026-11-28T20:12Z T22 review #21; T18, T19, T20, T26 in progress
2026-11-28 QA PR #2 (T1) and #3 (T2), merged, main b11fa04: CI green; DB on postgres 16 at the PR heads and PGlite on main; B12 verified fixed; API stack, signed-in WEB and SIM blocked; bugs B20, B21, B22, B23 (T1)
- 2026-11-28T20:17Z T20 review #24 (stacked on #17), T18 review #23, T26 review #22
- 2026-11-28T20:17Z T27 added (listings_select bulk read), map-agent
- 2026-11-28T20:19Z Rule added: agent GitHub comments start with [Dev]
2026-11-28 PR #9 merged as e3fc618 after review; B11 verified fixed on PGlite (main + #9); B24 not filed, listings_select bulk read is already tracked as T27 (repro evidence: ~/.claude/pr-reviews/boston-home/pr-5-bd018de/verify.md)
- 2026-11-28T20:22Z BA: open reviewer questions collected as D3-D14 with recommendations; #7 refund reconciliation needs none (no release yet)
- 2026-11-28T20:22Z T27 review #25 (stacked on #24)
- 2026-11-28T20:22Z #9 merged by the reviewer, B11 done
- 2026-11-28T20:29Z T28 added (CAPTCHA on email sign-in), blocked on provider account
- 2026-11-28T20:33Z Iryna decided D1-D3, D5, D7-D9, D11-D14; open: D4 (duplicates), D6 (sandbox), D10 (map limit); new T29 emails, T30 duplicates, T31 Google Maps, T33 meeting rules
- 2026-11-28T20:34Z T29 push, T30 moderation, T31 map in progress
- 2026-11-28T20:39Z T33 review #29 (main), T31 review #27 (stacked on #5)
- 2026-11-28T20:39Z T30 review #28 (stacked on #23)
- 2026-11-28 QA re-test PR #6 @8c20366 (PGlite): B9, B10, B13 (DB side), B14, B15 fixed; test_init 180/180
- 2026-11-28T20:43Z T29 review #30 (stacked on #20)
2026-11-28 Reviewer merged #9 (e3fc618), #21 (1c4f2cc), #6 (db73b4d); T6 and T22 done
- 2026-11-28T21:33Z #16 merged by the reviewer (T24 done); #29 rebased on main after the money fix
2026-11-28 Reviewer merged #16 (415e67f); #8, #7, #20 passed review but turned DIRTY (README.md, test_init.sql) and need a rebase; T34 added to stop the conflict loop
- 2026-11-28T21:56Z Rule added: agents rebase their own PR branches onto main on conflict or when behind
2026-11-29 QA re-test (PGlite): B5, B6 @fa2e80b #4; B7 @73dd6e7 #5 fixed
2026-11-29 Reviewer merged #32 (b901b86): DB tests are now supabase/tests/NNN_<feature>.sql, docs in docs/. Every open PR rebases once: move its test_init.sql additions into a new NNN_<feature>.sql (next free number) and its README additions into docs/<feature>.md. Already-reviewed PRs whose code patch is unchanged then only need a fast check
2026-11-29 Reviewer merged #4 (b4c0400, squash). #5, #7, #15, #20, #27 are reviewed with identical code but DIRTY again (i18n en/uk, README, _layout, account.test); T36 added
- 2026-11-28T22:54Z #29 merged by the reviewer; follow-up #33 for the after_block refund gap found on #14
2026-11-29 Reviewer squash-merged #29 (d590113) and #31 (6fc5071); tasks of merged PRs set to done: #4, #8
- 2026-11-28T23:06Z #33 merged by the reviewer, T33 done
2026-11-29 D15 decided by Iryna: ФОП for closed testing, ТОВ before public release; epic E11 added (T37-T42)
- 2026-11-29T00:27Z Iryna confirmed D9 again: moderators use separate staff accounts, as built in #6; no code change
- 2026-11-29T00:50Z BA gap check: added E11 launch readiness T43-T51
2026-11-30 QA re-test PR #53 @1c645c1 (jest): B23 fixed
- 2026-11-30T10:38Z T52 review #56; dependabot PRs #49, #51, #52 closed (major TS 7 and eslint 10)
- 2026-11-30T10:45Z T53 review #57: app and admin on the hosted Supabase project, manual Deploy database workflow (needs SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD secrets)
- 2026-11-30T11:26Z Iryna: dev shares the hosted Supabase project until T48; T48 must be done before the first tester joins
- 2026-11-30T11:30Z #57 merged by the reviewer, T53 done
- 2026-11-30T13:12Z T54 review #58; dependabot PRs #54 (Expo SDK pins) and #55 (@types/node 26) closed
- 2026-11-30 QA re-test PR #42 @e5485c8 (postgres 16, two sessions): B20 fixed, 10/10 + 10/10
- 2026-11-30 Board sync (moderation-agent): T12, T20, T21, T27, T36, B3, B4, B8 done (their PRs merged); B21 review #59, B22 review #60
- 2026-11-30 Reviewer verify PR #59 @e836491 (PGlite, paid mode, 2 runs): B21 fixed — listing and account delete refund once, met pairs not refunded, M-09b/M-09c pass
- 2026-11-30 Security audit (security-agent): T55, T56, T57 claimed; T58 to T61 added (T58, T59 for Iryna)
- 2026-11-30 Security audit: T55 review #61, T56 review #62, T57 review #63
- 2026-11-30 Reviewer verify PR #60 @2f9a7f7 (PGlite, paid mode, 2 runs): B22 fixed — no refund after the pair met; pending never-accepted requests refunded once on pause, listing and account delete; other refunds match main
- 2026-11-30T15:00Z T60 review #64; Dependabot npm version updates off, GitHub Actions updates stay on
- 2026-11-30 #61 merged by the reviewer, T55 done
- 2026-11-30 Iryna: app stays free until there is a user base; soft launch under the ФОП instead of closed testing (D15 updated; T41, T42, T48 adjusted)
- 2026-11-30 #62 merged by the reviewer, T56 done
- 2026-11-30 #63 merged by the reviewer, T57 done
- 2026-11-30 Security alerts task renumbered T60 -> T62 (T60 is the Dependabot task in #64)
- 2026-11-30 QA main @4912452 (integrated #57 #42 #58 #59 #14 #60 #61 #62 #63 #64): DB 9/10 exploratory passed + repo suite 40/40 files on PGlite, API blocked, WEB blocked, SIM blocked; bugs B24 (T33)
- 2026-12-01 B24 claimed by b24-agent
- 2026-12-01 B24 review #65: after_block refunds the request credit once by the pause rule (D13); DB suite passes on PostgreSQL 16
- 2026-12-01 T64 added and claimed by deps-agent: cross-spawn critical advisory fails npm audit in CI (seen on #65)
- 2026-12-01 T64 review #67 (cross-spawn 7.1.2 in both lockfiles, inbox test date made relative); #65 to be rebased once it lands
- 2026-12-01 #67 merged by the reviewer, T64 done; #65 rebased onto main @7419a56
- 2026-12-01 #65 merged by the reviewer, B24 done (block refunds pending requests either way, accepted ones only on the owner's block when the pair has not met)
- 2026-12-01 Iryna: a sender who blocked the owner of an accepted request gets no refund, also if the owner is later suspended after a report (B24, #65 as merged)
2026-12-03 QA web main @e089985 (guest only, hosted project read-only): DB n/a, API n/a, WEB 16/18 screens passed, SIM n/a; bugs B25 (T53), B26 (T40)
2026-12-03 Minor web findings filed as B27-B31 at Iryna's request; deploy-database.yml not run: the repo has no SUPABASE_ACCESS_TOKEN / SUPABASE_DB_PASSWORD secrets, so B25 waits for Iryna
2026-12-03 B27-B30 claimed by web-bugs-agent
2026-12-03 B27-B30 review: #74 (header link padding on web), #70 (app not-found screen), #68 (listings Try again), #72 (clean address after guest redirect); #68, #72 and #74 all touch src/app/index.tsx, later ones get rebased as earlier ones land
2026-12-04 support@ and privacy@boston-home.com live (Cloudflare Email Routing); B31 fixed on fix/B31-support-email (emails in legal texts + EXPO_PUBLIC_SUPPORT_EMAIL in .env), PR not opened yet; B26 split into B32-B36 (controller details, governing law, wording after D15, approve and draft: false, public privacy page)
2026-12-04 B32 name, B33 (law of Ukraine) and B34 (no closed-testing / LLC wording) done in the working tree for fix/B26-legal-texts; B32 waits for the postal address (PO box recommended, not a home address)
2026-12-04 Legal review (UA + EU) filed as B37-B44; decision by Iryna: EU launch without a GDPR art. 27 representative for the first year, she becomes it once she lives in the EU; B40, B42, B43 texts done in the working tree for fix/B26-legal-texts
2026-12-04 Decision: make irinium/boston-home private after the final QA run in the iOS Simulator (GitHub Free drops branch protection and the production reviewer on private repos; consider GitHub Pro)
- 2026-12-09 #69 merged by the reviewer, T10 done (spend_credit, refund_credit, post_credit; ledger writes once per spend and refund)
2026-12-09 #68 merged by the reviewer, B29 done; #72 and #74 rebased onto main
2026-12-09 #70 merged by the reviewer, B28 done
2026-12-09 #72 merged by the reviewer, B30 done
2026-12-09 #74 merged by the reviewer, B27 done
2026-12-09 #75 (B31) and #76 (B26: B32, B33, B34, B40, B42, B43) merged; legal texts stay draft: true until B35 (after B41, B44)
2026-12-16 T82 added: move iOS builds to Xcode 27 before April 2027 (App Store Connect warning 90725)
2026-12-16 B58 #111 (Reset in the filters header), B59 #112 (partner's pets: welcome / no / either way, migration 20270224), B53 #113 (language chips on the welcome screen), B51 #114 (sender's card on incoming requests, message of 10+ characters, migration 20270225) in review
2026-12-16 T73 #115 in review (child age bands 0-3/4-6/7-12/13-17, filters by children's ages and most children, migration 20270226)
2026-12-19 T85 added and claimed: speed up search under load (load tests 50469964454, 50512178684)
