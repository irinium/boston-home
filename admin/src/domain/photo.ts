export const PHOTO_BUCKETS = ['profile-photos', 'listing-photos'] as const;
export type PhotoBucket = (typeof PHOTO_BUCKETS)[number];

export type PhotoReviewStatus = 'pending' | 'approved' | 'rejected';

export interface PhotoRef {
  readonly bucket: PhotoBucket;
  readonly path: string;
}

/** Another account's photo that this one nearly matches (perceptual hash). */
export interface DuplicateMatch extends PhotoRef {
  readonly id: string;
  readonly ownerId: string;
  readonly ownerDisplayName: string | null;
  readonly status: PhotoReviewStatus;
  /** Differing bits out of 64; 0 is the same picture. */
  readonly distance: number;
}

export interface QueuedPhoto extends PhotoRef {
  readonly id: string;
  readonly ownerId: string;
  readonly ownerDisplayName: string | null;
  readonly ownerIsSuspended: boolean;
  /** Triage rank from the database: 0 for flagged duplicates, 1 for the rest. */
  readonly priority: number;
  readonly createdAt: Date;
  /** Exact `created_at` text, used only as a page cursor. */
  readonly cursorCreatedAt: string;
  readonly hashed: boolean;
  /** The image could not be read three times; a person has to look at it. */
  readonly hashFailed: boolean;
  readonly duplicate: DuplicateMatch | null;
}

/** How similar two photos are, for the moderator: identical, near-identical or merely similar. */
export function similarity(distance: number): 'identical' | 'near' | 'similar' {
  if (distance === 0) return 'identical';
  return distance <= 3 ? 'near' : 'similar';
}
