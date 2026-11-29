import type { AnalyticsGateway, GatewayResult } from '../application/ports';
import type { DailyTotal, Day } from '../domain/analytics';
import { callRpc, type RpcClient } from './rpc';
import { analyticsSchema } from './schemas';

/** Adapter to `admin_analytics`. */
export class SupabaseAnalyticsGateway implements AnalyticsGateway {
  constructor(private readonly rpc: RpcClient) {}

  dailyTotals(from: Day, to: Day): GatewayResult<DailyTotal[]> {
    return callRpc(this.rpc, 'admin_analytics', { p_from: from, p_to: to }, analyticsSchema);
  }
}
