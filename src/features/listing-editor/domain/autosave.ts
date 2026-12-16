import type { ListingDraft } from '@/lib/types';

import { listingErrors } from './validation';

/** Her listing's status as the editor knows it; `unknown` until it loaded (or when loading failed). */
export type EditorListingStatus = 'unknown' | 'none' | 'draft' | 'paused' | 'active' | 'hidden';

/**
 * The status to store her changes with when she leaves the editor, or null to store nothing.
 * A new listing or a draft is saved as a draft and a paused one stays paused; nothing is ever
 * published. Nothing is saved for an active listing (a draft save would unpublish it), for one a
 * moderator hid, before her listing loaded (it could be an active one), for an untouched form,
 * or when the database would refuse the row.
 */
export function autosaveStatus(status: EditorListingStatus, draft: ListingDraft, saved: ListingDraft): 'draft' | 'paused' | null {
  if (status !== 'none' && status !== 'draft' && status !== 'paused') return null;
  if (JSON.stringify(draft) === JSON.stringify(saved)) return null;
  if (Object.keys(listingErrors(draft)).length > 0) return null;
  return status === 'paused' ? 'paused' : 'draft';
}
