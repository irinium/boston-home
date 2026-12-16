import type { ListingDraft } from '@/lib/types';

/**
 * The editor form handed to the preview screen. Kept in memory rather than in the URL: the draft
 * holds up to 4,000+ characters of free text, and a preview must never be opened from a link.
 * It is kept with its owner's id, so after a sign-out another account on the same phone never
 * sees her unsaved text.
 */
let current: { owner: string; draft: ListingDraft } | null = null;

export const previewDraftStore = {
  set(owner: string, draft: ListingDraft) {
    current = { owner, draft };
  },
  get(owner: string | undefined): ListingDraft | null {
    return current && owner && current.owner === owner ? current.draft : null;
  },
};
