// Her unsaved editor form as the search card and the listing page show it to other members.
import type { AgeBand, ListingDraft, ListingSummary } from '@/lib/types';

/** What other members see of her profile next to the listing. */
export type PreviewOwner = { age_band: AgeBand | null; languages: string[] };

/** Id of the previewed listing: it may not be saved yet, and nothing in the preview links to it. */
export const PREVIEW_ID = 'preview';

/**
 * The listing row search would return for this draft, normalised the way `saveMyListing` stores
 * it (country codes in upper case, an empty target place as none). Values that depend on the
 * viewer stay empty: distance and best-match percent; the "met in video" badge comes from the
 * server only, so it is not shown.
 */
export function previewListing(draft: ListingDraft, owner: PreviewOwner): ListingSummary {
  return {
    ...draft,
    id: PREVIEW_ID,
    country_code: draft.country_code.toUpperCase(),
    target_country_code: draft.target_country_code?.trim().toUpperCase() || null,
    target_city: draft.target_city?.trim() || null,
    age_band: owner.age_band,
    languages: owner.languages,
    photo_count: draft.photo_paths.length,
    photo_paths: draft.photo_paths,
    distance_band: null,
    published_at: '',
    match_percent: null,
    met_in_video: null,
  };
}
