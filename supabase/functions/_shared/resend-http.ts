// Email provider adapter: Resend's HTTP API (EU region available; DPA on their site).
// Another provider means another adapter with the same shape.
import type { OutgoingEmail } from './emails.ts';

export const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
export const EMAIL_TIMEOUT_MS = 15000;

export function resendSender({ apiKey, from, replyTo, url = RESEND_EMAILS_URL }: { apiKey: string; from: string; replyTo?: string; url?: string }) {
  if (!apiKey || !from) throw new Error('RESEND_API_KEY and the sender address must be set');
  return async (email: OutgoingEmail) => {
    const res = await fetch(url, {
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
