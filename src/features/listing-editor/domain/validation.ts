// What a listing needs before it is stored. The rules mirror the check constraints on
// `public.listings` (20261127000000_init.sql), so the editor names the field instead of
// sending a row the database would refuse.
import type { ListingDraft } from '@/lib/types';

/** Places in the editor that can show an inline error, in the order they appear on screen. */
export const EDITOR_FIELDS = ['title', 'about', 'lookingFor', 'country', 'city', 'targetCountry', 'targetCity', 'photos', 'consent'] as const;
export type EditorField = (typeof EDITOR_FIELDS)[number];

/** Message keys under `editor.errors`. */
export type FieldErrorKey = 'titleLength' | 'country' | 'city' | 'tooLong' | 'tooManyPhotos' | 'consent' | 'updateApp';
export type FieldErrors = Partial<Record<EditorField, FieldErrorKey>>;

/** The editor field each draft value is shown in, so editing it clears its error. */
export const FIELD_OF: Partial<Record<keyof ListingDraft, EditorField>> = {
  title: 'title',
  about: 'about',
  looking_for: 'lookingFor',
  country_code: 'country',
  city: 'city',
  target_country_code: 'targetCountry',
  target_city: 'targetCity',
  photo_paths: 'photos',
};

const TITLE_MIN = 3;
const SHORT_TEXT_MAX = 80;
const LONG_TEXT_MAX = 2000;
const PHOTOS_MAX = 3;
const COUNTRY_CODE = /^[A-Z]{2}$/;

const length = (text: string | null) => (text ?? '').trim().length;

/** Field errors for a listing about to be saved; empty when the database would accept it. */
export function listingErrors(draft: ListingDraft): FieldErrors {
  const errors: FieldErrors = {};
  if (length(draft.title) < TITLE_MIN || length(draft.title) > SHORT_TEXT_MAX) errors.title = 'titleLength';
  if (length(draft.about) > LONG_TEXT_MAX) errors.about = 'tooLong';
  if (length(draft.looking_for) > LONG_TEXT_MAX) errors.lookingFor = 'tooLong';
  if (!COUNTRY_CODE.test(draft.country_code.trim().toUpperCase())) errors.country = 'country';
  if (length(draft.city) < 1 || length(draft.city) > SHORT_TEXT_MAX) errors.city = 'city';
  const target = draft.target_country_code?.trim();
  if (target && !COUNTRY_CODE.test(target.toUpperCase())) errors.targetCountry = 'country';
  if (length(draft.target_city) > SHORT_TEXT_MAX) errors.targetCity = 'tooLong';
  if (draft.photo_paths.length > PHOTOS_MAX) errors.photos = 'tooManyPhotos';
  return errors;
}

/** The field to scroll to: the first one with an error, in screen order. */
export function firstErrorField(errors: FieldErrors): EditorField | undefined {
  return EDITOR_FIELDS.find((field) => errors[field] !== undefined);
}
