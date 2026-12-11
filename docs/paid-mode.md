# Paid mode in the app

Requests cost credits only when `app_settings.paid_requests_enabled` is on (it is off while the app is free, see the legal entity plan). The server alone decides what a request or meeting costs.

The app reads the switch once per run (`usePaidMode` / `loadPaidMode` in `src/features/credits/use-paid-mode.ts`). While it is off, or cannot be read, the app shows nothing about credits or payment (B57):

- the account screen hides the balance and the "Buy credits" button;
- "Request sent" no longer promises a credit back;
- the pause warning and the "welcome back" note do not mention credits;
- the email settings hint does not mention receipts;
- cancelling a meeting does not promise a credit back;
- support's intro does not name credits (in both modes).

Meeting prices were already shown only when the server says a meeting costs a credit. The purchase receipt email is sent only after a purchase, so it never goes out in free mode. Turning the switch on brings every credit screen back without a release.
