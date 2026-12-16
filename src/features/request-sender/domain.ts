// Pure rules for the sender's card and the request message (B51).
import type { RequestSender } from './api';

/** Mirrors request_message_min_length() in the database, which refuses shorter messages. */
export const MIN_MESSAGE_LENGTH = 10;

/** How many more characters the message needs; 0 once it is long enough. */
export function charactersMissing(message: string): number {
  return Math.max(0, MIN_MESSAGE_LENGTH - message.trim().length);
}

/** Senders keyed by request, for the inbox list. */
export function byRequest(senders: RequestSender[]): Record<string, RequestSender> {
  return Object.fromEntries(senders.map((s) => [s.request_id, s]));
}

/** "Akureyri, Iceland", "Iceland" or null: where she lives, from her own listing. */
export function place(sender: RequestSender, countryName: (code: string) => string): string | null {
  const country = sender.country_code ? countryName(sender.country_code) : null;
  return [sender.city, country].filter((p): p is string => !!p).join(', ') || null;
}
