import { addDays, summarize, toDay, type AnalyticsSummary } from '../domain/analytics';
import type { ModerationErrorCode } from '../domain/errors';
import { ok, type Result } from '../domain/result';
import type { AnalyticsGateway } from './ports';

/** The ranges the panel offers, in days including today. */
export const ANALYTICS_RANGES = [7, 30, 90] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/** Use case: product totals for the last N days, counted in UTC days like the database. */
export class AnalyticsService {
  constructor(
    private readonly gateway: AnalyticsGateway,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async load(range: AnalyticsRange): Promise<Result<AnalyticsSummary, ModerationErrorCode>> {
    const to = toDay(this.now());
    const from = addDays(to, -(range - 1));
    const result = await this.gateway.dailyTotals(from, to);
    return result.ok ? ok(summarize(result.value, from, to)) : result;
  }
}
