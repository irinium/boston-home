// Turns a refused save into something she can act on. The codes come from the triggers on
// `public.listings` (guard_listing, guard_rules_listing, guard_consent_listing,
// guard_admin_listing) and its check constraints; anything else stays the generic error.
import type { EditorField, FieldErrorKey } from './validation';

/** Message keys under `editor.errors` for errors that belong to no single field. */
export type FormErrorKey = 'verification' | 'hidden' | 'rules' | 'staff' | 'offline' | 'generic';

export type SaveError = { field: EditorField; key: FieldErrorKey } | { field?: undefined; key: FormErrorKey };

const RAISED: Record<string, SaveError> = {
  verification_required: { key: 'verification' },
  listing_hidden_by_moderation: { key: 'hidden' },
  listing_status_forbidden: { key: 'hidden' },
  rules_not_accepted: { key: 'rules' },
  consent_required: { field: 'consent', key: 'consent' },
  staff_account_cannot_be_member: { key: 'staff' },
};

// Postgres names a column check `<table>_<column>_check`.
const CONSTRAINTS: Record<string, SaveError> = {
  listings_title_check: { field: 'title', key: 'titleLength' },
  listings_about_check: { field: 'about', key: 'tooLong' },
  listings_looking_for_check: { field: 'lookingFor', key: 'tooLong' },
  listings_country_code_check: { field: 'country', key: 'country' },
  listings_city_check: { field: 'city', key: 'city' },
  listings_target_country_code_check: { field: 'targetCountry', key: 'country' },
  listings_target_city_check: { field: 'targetCity', key: 'tooLong' },
  listings_photo_paths_check: { field: 'photos', key: 'tooManyPhotos' },
};

const OFFLINE = /network request failed|failed to fetch|network error/i;

export function saveError(error: unknown): SaveError {
  const message = error instanceof Error ? error.message : '';
  const raised = RAISED[message.trim()];
  if (raised) return raised;
  const constraint = /violates check constraint "([a-z_]+)"/.exec(message)?.[1];
  if (constraint && CONSTRAINTS[constraint]) return CONSTRAINTS[constraint];
  if (OFFLINE.test(message)) return { key: 'offline' };
  return { key: 'generic' };
}
