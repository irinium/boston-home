import type { ListingSummary } from '@/lib/types';

export function listing(overrides: Partial<ListingSummary> = {}): ListingSummary {
  return {
    id: 'l1',
    title: 'Looking for a calm home',
    about: 'Two kids and a cat.',
    looking_for: 'Someone kind.',
    country_code: 'IT',
    city: 'Roma',
    target_country_code: null,
    target_city: null,
    age_band: '35_44',
    languages: ['uk', 'en'],
    children_age_bands: [],
    partner_children: 'any',
    partner_pets: 'any',
    pets: [],
    pet_allergy: false,
    smoking: 'no',
    alcohol: null,
    diet: null,
    chronotype: null,
    work_mode: null,
    living_arrangement: null,
    relocation: null,
    move_in: null,
    separate_rooms: null,
    expenses: null,
    has_children: true,
    children_count: 2,
    photo_count: 1,
    photo_paths: null,
    approx_lat: null,
    approx_lng: null,
    distance_band: null,
    published_at: '2026-11-01T10:00:00Z',
    match_percent: null,
    met_in_video: null,
    ...overrides,
  };
}

/** The meeting rules as `meeting_rules()` returns them today (features/meeting-rules). */
export const MEETING_RULES = {
  joinOpensBeforeMs: 10 * 60_000,
  joinClosesAfterMs: 12 * 3_600_000,
  reservedMs: 60 * 60_000,
  bookingNoticeMs: 30 * 60_000,
  bookingStepMs: 30 * 60_000,
  joinErrors: ['meeting_not_found', 'meeting_not_active', 'too_early', 'meeting_over'],
  bookingErrors: ['too_soon', 'slot_taken'],
};
