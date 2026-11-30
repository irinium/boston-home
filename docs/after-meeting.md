# After the meeting: check-in and "Met in video" badge

**"Is everything OK?"** After a video meeting that took place and that she joined, each woman gets a card in
the inbox with *Everything is fine*, *Report* and *Block*. It appears once the reserved window has ended, stays
for 14 days, and is answered once per meeting. The other woman is never told. Report stores no answer: the
card goes away once her report about this meeting (or about the other woman since its start) exists, so going
back or a failed send keeps it. A meeting cancelled before its start asks nothing; one cancelled after it
started (a block, a paused listing or a suspension right after the call) keeps the question.

**"Met in video" badge** (decision D1). `met_in_video(user)` is the one place for the rule: a meeting counts
only when both women joined the call (Daily presence, `both_joined`), it was not cancelled, the other woman is
not suspended, and neither has blocked the other (a report also blocks). A booked slot nobody joined never
counts, so two accounts of one person cannot earn it.

The badge is the last column of `listing_summary` and is filled for trusted viewers only, on search results,
map cards and the listing screen. Search takes an optional `p_met_in_video` filter ("Only women who have met
someone in video"), offered to trusted members and ignored for everyone else, so it cannot probe accounts.
Request rules that need the badge (`requests_met_only`) use the same function.

Database: `supabase/migrations/20270214000000_after_meeting.sql`. App: `src/features/after-meeting`.
Tests: `supabase/tests/190_after_meeting.sql`.
