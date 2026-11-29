import type { AccountLinkGateway, GatewayResult, SignalCursor } from '../application/ports';
import type { AccountLink } from '../domain/accountLink';
import { callRpc, type RpcClient } from './rpc';
import { linkQueueSchema, voidSchema } from './schemas';

/** Adapter to `admin_link_queue` and `admin_decide_link`. */
export class SupabaseAccountLinkGateway implements AccountLinkGateway {
  constructor(private readonly rpc: RpcClient) {}

  linkQueue(after: SignalCursor | null, limit: number): GatewayResult<AccountLink[]> {
    return callRpc(this.rpc, 'admin_link_queue', {
      p_after_created_at: after?.createdAt ?? null,
      p_after_id: after?.id ?? null,
      p_limit: limit,
    }, linkQueueSchema);
  }

  decideLink(linkId: string, samePerson: boolean, reason: string): GatewayResult<void> {
    return callRpc(this.rpc, 'admin_decide_link', { p_link_id: linkId, p_same_person: samePerson, p_reason: reason }, voidSchema);
  }
}
