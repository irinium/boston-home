# Meetings

Scheduling and paying for meetings. The video call itself is in [video-meetings.md](video-meetings.md).

- **Meetings.** Each booking reserves a 60-minute window; it is the gap between meetings and does not limit the call. The database offers only free starts (`bookable_starts`), rejects overlapping free time, and marks meetings completed 12 hours after the start (`complete_past_meetings`, scheduled with pg_cron every 30 minutes).
- **Repeat meetings.** The first meeting of a request is covered by the request's credit. After the pair has met (12 hours after a start; a started meeting cannot be cancelled), each further booking costs the requester 1 credit (`meeting_cost`). The app shows the price (`meeting_price`) and asks first. The credit comes back if the meeting is cancelled before the start, or later by a block or by suspending the other woman.
