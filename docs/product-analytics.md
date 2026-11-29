# Product analytics

Only daily totals of six product events are kept, in our own database (`analytics_daily`): sign-ups, listings published, requests sent, requests accepted, meetings booked and meetings met (both women joined the call). There are no ad SDKs or trackers, the app sends nothing extra, and no event is tied to an account: database triggers add 1 to the day's total as the event happens. Days are UTC calendar days. The totals hold no personal data, so they stay when an account is deleted.

Moderators see the totals in the Statistics tab of the admin panel (`admin_analytics`, at most a year at a time), with the share of requests accepted and of booked meetings that took place. Members and guests cannot read them.

Counting starts when the migration is applied; earlier activity is not backfilled.
