import type { AccountLink } from '../domain/accountLink';
import type { ModerationErrorCode } from '../domain/errors';
import { parseReason } from '../domain/reason';
import type { Result } from '../domain/result';
import { ok } from '../domain/result';
import type { Page } from './moderationService';
import { PAGE_SIZE } from './moderationService';
import type { AccountLinkGateway, SignalCursor } from './ports';

type Outcome<T = void> = Promise<Result<T, ModerationErrorCode>>;

/** Use cases of the linked-accounts queue: same person (confirm) or not (dismiss), with a reason. */
export class AccountLinkService {
  constructor(
    private readonly gateway: AccountLinkGateway,
    private readonly pageSize: number = PAGE_SIZE,
  ) {}

  async loadQueue(after: SignalCursor | null = null): Outcome<Page<AccountLink, SignalCursor>> {
    const result = await this.gateway.linkQueue(after, this.pageSize);
    if (!result.ok) return result;
    const rows = result.value;
    const last = rows.at(-1);
    const next = rows.length === this.pageSize && last ? { createdAt: last.cursorCreatedAt, id: last.id } : null;
    return ok({ rows, next });
  }

  confirm(linkId: string, reason: string): Outcome {
    return this.decide(linkId, true, reason);
  }

  dismiss(linkId: string, reason: string): Outcome {
    return this.decide(linkId, false, reason);
  }

  private async decide(linkId: string, samePerson: boolean, reason: string): Outcome {
    const parsed = parseReason(reason);
    return parsed.ok ? this.gateway.decideLink(linkId, samePerson, parsed.value) : parsed;
  }
}
