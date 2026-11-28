# Boston Home — Task Board
Lives on the `board` branch of irinium/boston-home (never merged into main). Edit with: `git fetch origin board && git checkout board`, change one line, commit, `git push origin board`. If the push is rejected, `git pull --rebase origin board` and retry: the first push wins a claim.
Rules: an agent claims a task by setting `owner` + `status: in_progress` in one commit before starting.
Bugs: a bug goes to the agent that owns the affected files if its PR is still open or merged within the last day (same branch, context still cached). Otherwise a fresh agent takes it with a minimal brief: bug, files, PR link.
Status: todo | in_progress | review | done | blocked. Bugs use type `bug` (QA agent adds them under "Bugs").
Format per line: `- [ID] type | status | owner | PR | title`

## Epic E1 — Core & merge order (owner: main thread)
- [T1] task | review | main | #2 | Filters, profile, meeting booking
- [T2] task | review | main | #3 | Video meetings

## Epic E2 — Map
- [T3] task | review | map-agent | #5 | Map of listings (approx. location)
## Epic E3 — Credits
- [T4] task | review | credits-agent | #7 | Credit purchases
## Epic E4 — Push notifications
- [T5] task | review | push-agent | #8 | Push notifications
## Epic E5 — Moderation
- [T6] task | review | moderation-agent | #6 | Moderation admin panel
## Epic E6 — Data export & legal
- [T7] task | review | legal-agent | #4 | Data export + legal pages
## Epic E7 — Agent dashboard
- [T8] task | done | dashboard-agent | - | Gamified office UI for agents (artifact; data: board/office/build.py)

## Bugs
(QA agent appends here: `- [B1] bug | todo | - | - | title — repro steps`)
