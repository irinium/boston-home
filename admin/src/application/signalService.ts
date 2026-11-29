import type { ModerationErrorCode } from '../domain/errors';
import { parseReason } from '../domain/reason';
import type { Result } from '../domain/result';
import { ok } from '../domain/result';
import type { BehaviourSignal } from '../domain/signal';
import type { Page } from './moderationService';
import { PAGE_SIZE } from './moderationService';
import type { SignalCursor, SignalGateway } from './ports';

type Outcome<T = void> = Promise<Result<T, ModerationErrorCode>>;

/**
 * Use cases of the suspicious-behaviour queue. Confirming gives the account a lower request
 * limit for a while; clearing closes the signal without one. Both need a reason. Suspending stays a separate action.
 */
export class SignalService {
  constructor(
    private readonly gateway: SignalGateway,
    private readonly pageSize: number = PAGE_SIZE,
  ) {}

  async loadQueue(after: SignalCursor | null = null): Outcome<Page<BehaviourSignal, SignalCursor>> {
    const result = await this.gateway.signalQueue(after, this.pageSize);
    if (!result.ok) return result;
    const rows = result.value;
    const last = rows.at(-1);
    const next = rows.length === this.pageSize && last ? { createdAt: last.cursorCreatedAt, id: last.id } : null;
    return ok({ rows, next });
  }

  confirm(signalId: string, reason: string): Outcome {
    return this.decide(signalId, true, reason);
  }

  clear(signalId: string, reason: string): Outcome {
    return this.decide(signalId, false, reason);
  }

  private async decide(signalId: string, confirm: boolean, reason: string): Outcome {
    const parsed = parseReason(reason);
    return parsed.ok ? this.gateway.decideSignal(signalId, confirm, parsed.value) : parsed;
  }
}
