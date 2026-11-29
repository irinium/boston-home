export const ANALYTICS_METRICS = [
  'sign_up',
  'listing_published',
  'request_sent',
  'request_accepted',
  'meeting_booked',
  'meeting_met',
] as const;
export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];

/** A UTC calendar day as `YYYY-MM-DD`, the way the database stores it. */
export type Day = string;

/** One event's total on one day. Totals only: no event is tied to an account. */
export interface DailyTotal {
  readonly day: Day;
  readonly metric: AnalyticsMetric;
  readonly count: number;
}

export type MetricCounts = Readonly<Record<AnalyticsMetric, number>>;

export interface AnalyticsSummary {
  readonly from: Day;
  readonly to: Day;
  readonly totals: MetricCounts;
  /** Every day of the range, newest first, with zeros for days without events. */
  readonly days: readonly { readonly day: Day; readonly counts: MetricCounts }[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function toDay(date: Date): Day {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: Day, days: number): Day {
  return toDay(new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS));
}

function zeros(): Record<AnalyticsMetric, number> {
  return Object.fromEntries(ANALYTICS_METRICS.map((m) => [m, 0])) as Record<AnalyticsMetric, number>;
}

/** Totals for the whole range and per day, from the rows the database returned. */
export function summarize(rows: readonly DailyTotal[], from: Day, to: Day): AnalyticsSummary {
  const totals = zeros();
  const byDay = new Map<Day, Record<AnalyticsMetric, number>>();
  for (let day = to; day >= from; day = addDays(day, -1)) byDay.set(day, zeros());
  for (const row of rows) {
    const counts = byDay.get(row.day);
    if (!counts) continue;
    counts[row.metric] += row.count;
    totals[row.metric] += row.count;
  }
  return { from, to, totals, days: [...byDay].map(([day, counts]) => ({ day, counts })) };
}

/** Share of `part` in `whole` as a whole percent, or null when there is nothing to divide by. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}
