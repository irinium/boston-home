// The meeting rules as the database defines them (`meeting_rules()`), and the pure logic the
// app builds on them. The app has no copy of the values: it reads them before using them.

export type MeetingRules = {
  /** The room opens this long before the start. */
  joinOpensBeforeMs: number;
  /** The room can be joined until this long after the start; then the meeting is over. */
  joinClosesAfterMs: number;
  /** How long a booking reserves (the call itself has no time limit). */
  reservedMs: number;
  /** A booking needs at least this much notice. */
  bookingNoticeMs: number;
  /** Bookable start times are offered on this grid. */
  bookingStepMs: number;
  /** Error codes of joining a meeting that the database raises. */
  joinErrors: string[];
  /** Error codes of booking a meeting that the database raises. */
  bookingErrors: string[];
};

const MINUTE = 60_000;

const MINUTE_FIELDS = {
  joinOpensBeforeMs: 'join_opens_before_minutes',
  joinClosesAfterMs: 'join_closes_after_minutes',
  reservedMs: 'reserved_minutes',
  bookingNoticeMs: 'booking_notice_minutes',
  bookingStepMs: 'booking_step_minutes',
} as const;

export class MeetingRulesError extends Error {}

const isCodes = (v: unknown): v is string[] => Array.isArray(v) && v.every((c) => typeof c === 'string');

/** Reads the `meeting_rules()` answer; throws on any missing or malformed field. */
export function parseMeetingRules(raw: unknown): MeetingRules {
  if (!raw || typeof raw !== 'object') throw new MeetingRulesError('meeting rules missing');
  const r = raw as Record<string, unknown>;
  const times = {} as Record<keyof typeof MINUTE_FIELDS, number>;
  for (const [field, column] of Object.entries(MINUTE_FIELDS) as [keyof typeof MINUTE_FIELDS, string][]) {
    const value = r[column];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new MeetingRulesError(`meeting rule ${column} invalid`);
    }
    times[field] = value * MINUTE;
  }
  if (!isCodes(r.join_errors) || !isCodes(r.booking_errors)) throw new MeetingRulesError('meeting error codes invalid');
  return { ...times, joinErrors: r.join_errors, bookingErrors: r.booking_errors };
}

/** Whether a meeting's room can be joined at `now` (ms), by the same window as `meeting_for_join`. */
export function joinState(rules: MeetingRules, startsAt: string, now: number): 'waiting' | 'open' | 'over' {
  const start = Date.parse(startsAt);
  if (now < start - rules.joinOpensBeforeMs) return 'waiting';
  if (now > start + rules.joinClosesAfterMs) return 'over';
  return 'open';
}

/** Whole minutes of a duration, for texts such as "opens 10 minutes before the start". */
export const minutes = (ms: number): number => Math.round(ms / MINUTE);

/** Whether `code` has a text in `texts` (one language's error texts), so the screen can explain it. */
export function hasText<T extends object>(texts: T, code: string | null): code is Extract<keyof T, string> {
  return code !== null && Object.prototype.hasOwnProperty.call(texts, code);
}
