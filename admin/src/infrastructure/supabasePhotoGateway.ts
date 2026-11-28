import type { GatewayResult, PhotoGateway, QueueCursor } from '../application/ports';
import type { PhotoBucket, QueuedPhoto } from '../domain/photo';
import { fail, ok } from '../domain/result';
import { callRpc, toErrorCode, type RpcClient, type RpcError } from './rpc';
import { photoQueueSchema, voidSchema } from './schemas';

/** The one Storage call the panel needs. */
export interface SignedUrlClient {
  createSignedUrl(bucket: string, path: string, expiresIn: number): Promise<{
    data: { signedUrl: string } | null;
    error: RpcError | null;
  }>;
}

/** Signed links expire quickly: a copied link stops working soon after the review. */
export const PHOTO_URL_SECONDS = 120;

/** Adapter to `admin_photo_queue`, `admin_decide_photo` and Storage signed URLs. */
export class SupabasePhotoGateway implements PhotoGateway {
  constructor(
    private readonly rpc: RpcClient,
    private readonly storage: SignedUrlClient,
  ) {}

  photoQueue(after: QueueCursor | null, limit: number): GatewayResult<QueuedPhoto[]> {
    return callRpc(this.rpc, 'admin_photo_queue', {
      p_after_priority: after?.priority ?? null,
      p_after_created_at: after?.createdAt ?? null,
      p_after_id: after?.id ?? null,
      p_limit: limit,
    }, photoQueueSchema);
  }

  decidePhoto(reviewId: string, approve: boolean, reason: string): GatewayResult<void> {
    return callRpc(this.rpc, 'admin_decide_photo', { p_review_id: reviewId, p_approve: approve, p_reason: reason }, voidSchema);
  }

  async photoUrl(bucket: PhotoBucket, path: string): GatewayResult<string> {
    try {
      const { data, error } = await this.storage.createSignedUrl(bucket, path, PHOTO_URL_SECONDS);
      if (error || !data) return fail(error ? toErrorCode(error) : 'unexpected');
      return ok(data.signedUrl);
    } catch (thrown) {
      return fail(toErrorCode({ message: thrown instanceof Error ? thrown.message : String(thrown) }));
    }
  }
}
