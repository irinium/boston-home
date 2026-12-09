# Interaction guard

One database function decides whether two people may interact: `public.can_interact(actor, other, action)`.
Actions are the enum `public.interaction`: `request`, `accept`, `book`, `join`, `notify` and `moderate`.

- **Member actions** (`request`, `accept`, `book`, `join`, `notify`): both accounts exist, neither is
  suspended, there is no block in either direction, and they are two different people.
- **Moderator actions** (`moderate`): the actor is an admin whose account is not suspended, and the target
  is not the moderator herself. Blocks do not apply to moderators.

Where it is used:

| Entry point | Action | Refusal |
| --- | --- | --- |
| `send_connection_request` | `request` | `listing_unavailable` |
| `respond_to_request` (accept) | `accept` (through `can_meet`) | `cannot_meet` |
| `book_meeting`, `bookable_starts` | `book` (through `can_meet`) | `cannot_meet`, empty list |
| `meeting_for_join` (meeting-join Edge Function) | `join` (through `can_meet`) | `meeting_not_active` |
| `notification_deliverable` (push sender), `notify_on_request`, `notify_on_meeting` | `notify` | not queued or skipped |
| `email_deliverable` (request email) | `notify` | skipped |
| `require_admin` (through `admin_access`), `forbid_self_moderation` | `moderate` | `not_admin`, `self_moderation` |
| Triggers on `connection_requests` and `meetings` | `request`, `accept`, `book` | `listing_unavailable`, `cannot_meet` |

`can_meet(a, b)` is kept as the pair form of the same rule. The table triggers are a backstop: a function
that forgets the guard still cannot write a request, an acceptance or a scheduled meeting for a pair that
may not interact. Ending an interaction (decline, withdraw, cancel, block, report) is never guarded.

**Out of scope: listing reads.** Who may see a listing (`search_listings`, `map_listings`, `listing_detail`,
`listing_photo_open_to_me`, `listing_owner_for_action`) follows its own visibility rules: the owner's audience
settings, `is_trusted` for suspension, and `is_blocked_between` for blocks, with the exception that a woman who
blocked an owner can still report her. These reads are not interactions in this sense, are not routed through
`can_interact`, and are not part of the classification check below.

## Adding a function

`supabase/tests/270_interaction_guard.sql` runs every entry point above in each state of a pair (active,
either woman suspended, a block in either direction) and checks moderators through the admin RPCs. It also
fails when a function that reads or writes requests, meetings or the push and email queues is in neither
its guarded list nor its exempt list. A new function that lets two members interact calls `can_interact`
(or `can_meet`), goes in the guarded list and gets a row in the matrix; any other one goes in the exempt
list with its reason.
