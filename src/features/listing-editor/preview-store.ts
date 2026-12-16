import type { ListingDraft } from '@/lib/types';

/**
 * The editor form handed to the preview screen. Kept in memory rather than in the URL: the draft
 * holds up to 4,000+ characters of free text, and a preview must never be opened from a link.
 */
let current: ListingDraft | null = null;

export const previewDraftStore = {
  set(draft: ListingDraft) {
    current = draft;
  },
  get(): ListingDraft | null {
    return current;
  },
};
