// Email provider adapter: Resend's HTTP API (EU region available; DPA on their site).
// Another provider means another adapter with the same shape.
import type { OutgoingEmail } from './emails.ts';

export const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
export const EMAIL_TIMEOUT_MS = 15000;

/** `url` (env RESEND_API_URL) points local runs at a stub; empty means the real Resend API. */
export function resendSender({ apiKey, from, replyTo, url }: { apiKey: string; from: string; replyTo?: string; url?: string }) {
  if (!apiKey || !from) throw new Error('RESEND_API_KEY and EMAIL_FROM must be set');
  const endpoint = url || RESEND_EMAILS_URL;
  return async (email: OutgoingEmail) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email.to],
        subject: email.subject,
        text: email.text,
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(email.headers ? { headers: email.headers } : {}),
      }),
      signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`email provider answered ${res.status}`);
  };
}
