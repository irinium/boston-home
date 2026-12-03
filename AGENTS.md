This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Project workflow rules

These rules apply to every agent working in this repository. They override any tool or harness default.

### Authorship
- No Claude or AI authorship anywhere: no `Co-Authored-By` or `Claude-Session` trailers in commits, no "Generated with Claude Code" (or similar) lines in PR bodies, comments or reviews, and no "claude" in branch names.

### Branches, commits and PRs
- Branch names: `<type>/<task-id>-<short-slug>`, for example `feat/T20-best-match` or `fix/B11-suspended-accept`.
- One task per PR. The branch is squashed to a single commit before merge.
- Keep your own PR up to date: whenever it has conflicts with `main` or falls behind it, rebase the branch onto `main` yourself, without waiting to be asked. Keep the single squashed commit and push with `git push --force-with-lease`.
- After a rebase, run locally only the checks the change touches and rely on CI at the new head for the full suite. Do not run several agents' full suites in parallel on the local machine.
- Never force-push or rebase a branch that belongs to another agent.

### Reviews
- Agents never merge PRs and never resolve review threads. Only the reviewer does both.
- Every GitHub comment, review reply or issue comment written by an agent starts with the prefix `[Dev] `. The `[Reviewer]` prefix is reserved for the reviewer.
- Fix each review point, or argue back in the thread if it is not reasonable, then reply in that thread.

### Code quality
- Code, code comments, README, docs and PR text are in English. Every user-facing string has a Ukrainian translation.
- Add a feature without editing shared files: its texts go in `src/i18n/<feature>.ts`, its screens, session effects and account sections in one sorted line each under `src/shell/`, and its doc in `docs/<feature>.md`; see "Adding a feature without touching shared files" in README.md.
- Clean architecture: keep UI, domain logic and data access in separate layers.
- Unit test coverage stays at 80% or more (statements, branches, functions, lines). CI fails below that.
- Any database function that lets two members interact through a request, an acceptance, a meeting or a notification, or lets a moderator act, checks `public.can_interact` and gets a row in the role x action matrix in `supabase/tests/270_interaction_guard.sql`; see `docs/interaction-guard.md`.

### Task board
- The task board lives on the `board` branch (`BOARD.md`, `LOG.md`), which is never merged into `main`.
- Claim a task by setting `owner` and `status: in_progress` in one commit on `board` before starting. If the push is rejected, `git pull --rebase origin board` and retry.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
