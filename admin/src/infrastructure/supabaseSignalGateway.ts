import type { GatewayResult, SignalCursor, SignalGateway } from '../application/ports';
import type { BehaviourSignal } from '../domain/signal';
import { callRpc, type RpcClient } from './rpc';
import { signalQueueSchema, voidSchema } from './schemas';

/** Adapter to `admin_signal_queue` and `admin_decide_signal`. */
export class SupabaseSignalGateway implements SignalGateway {
  constructor(private readonly rpc: RpcClient) {}

  signalQueue(after: SignalCursor | null, limit: number): GatewayResult<BehaviourSignal[]> {
    return callRpc(this.rpc, 'admin_signal_queue', {
      p_after_created_at: after?.createdAt ?? null,
      p_after_id: after?.id ?? null,
      p_limit: limit,
    }, signalQueueSchema);
  }

  decideSignal(signalId: string, confirm: boolean, reason: string): GatewayResult<void> {
    return callRpc(this.rpc, 'admin_decide_signal', { p_signal_id: signalId, p_confirm: confirm, p_reason: reason }, voidSchema);
  }
}
