import type { ModerationErrorCode } from '../domain/errors';
import type { PhotoRef, QueuedPhoto } from '../domain/photo';
import { parseNote, parseReason } from '../domain/reason';
import type { Result } from '../domain/result';
import { ok } from '../domain/result';
import type { Page } from './moderationService';
import { PAGE_SIZE } from './moderationService';
import type { GatewayResult, PhotoGateway, QueueCursor } from './ports';

type Outcome<T = void> = Promise<Result<T, ModerationErrorCode>>;

/** Use cases of photo review. Rejecting needs a reason; approving takes an optional note. */
export class PhotoModerationService {
  constructor(
    private readonly gateway: PhotoGateway,
    private readonly pageSize: number = PAGE_SIZE,
  ) {}

  async loadQueue(after: QueueCursor | null = null): Outcome<Page<QueuedPhoto, QueueCursor>> {
    const result = await this.gateway.photoQueue(after, this.pageSize);
    if (!result.ok) return result;
    const rows = result.value;
    const last = rows.at(-1);
    const next = rows.length === this.pageSize && last
      ? { priority: last.priority, createdAt: last.cursorCreatedAt, id: last.id }
      : null;
    return ok({ rows, next });
  }

  async approve(reviewId: string, note: string = ''): Outcome {
    const parsed = parseNote(note);
    return parsed.ok ? this.gateway.decidePhoto(reviewId, true, parsed.value) : parsed;
  }

  async reject(reviewId: string, reason: string): Outcome {
    const parsed = parseReason(reason);
    return parsed.ok ? this.gateway.decidePhoto(reviewId, false, parsed.value) : parsed;
  }

  photoUrl(photo: PhotoRef): GatewayResult<string> {
    return this.gateway.photoUrl(photo.bucket, photo.path);
  }
}
