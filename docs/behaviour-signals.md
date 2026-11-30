# Suspicious behaviour signals

Real signs of spam or fraud open a signal in the moderation panel: more than 10 requests within an hour (or her whole daily request limit within an hour, while that limit is lower), a new account mass-sending requests right away, repeated attempts to pass contact details that the filter blocks, a link in a request or a listing, and reports from several members. The same text sent to several women is not a signal on its own; it is shown as extra evidence on a burst.

An open signal only puts the account in the moderators' queue and does not limit her. Only a signal a moderator confirms lowers her limit to 1 request a day, for 30 days. Nothing is banned automatically. The thresholds live in the one-row table `behaviour_signal_settings`; see [admin/README.md](../admin/README.md).

The request screen reports a message the contact filter stops with `record_blocked_request_message`, because the refusal inside `send_connection_request` rolls back anything it would record. Only a message the filter really blocks counts. The `blocked_request_messages` row keeps only the time and whether the text had a link. When a `link_in_text` or `contact_attempt` signal is raised, its `details` keep the latest blocked text for the moderator, and it is deleted with the account. The moderation log keeps only the counts of a decided signal, never its text.
