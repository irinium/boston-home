# Meetings

Scheduling and paying for meetings. The video call itself is in [video-meetings.md](video-meetings.md).

- **Meetings.** Each booking reserves a 60-minute window; it is the gap between meetings and does not limit the call. The database offers only free starts (`bookable_starts`), rejects overlapping free time, and finishes meetings 12 hours after the start (`complete_past_meetings`, scheduled with pg_cron every 30 minutes): `completed` when both joined, `missed` otherwise.
- **Repeat meetings.** The first meeting of a request is covered by the request's credit. A pair has met only when both women joined the call (Daily's `participant.joined` webhook, `supabase/functions/daily-webhook`, recorded in `meeting_attendance`; see [video meetings](video-meetings.md)). After that, each further booking costs the requester 1 credit (`meeting_cost`); the app shows the price (`meeting_price`) and asks first. A call both joined cannot be cancelled.
- **Refunds of paid meetings.** The payer gets her credit back when the meeting is cancelled before the start, cancelled after the start by the other woman, ended by a block by the other woman, a suspension or a pause, or missed. She gets nothing when the other woman came and she did not, and the meeting is missed or she cancels it or blocks the other woman herself (`meetings.cancelled_by`).
