import { saveError } from './save-error';

describe('saveError', () => {
  it.each([
    ['verification_required', { key: 'verification' }],
    ['listing_hidden_by_moderation', { key: 'hidden' }],
    ['listing_status_forbidden', { key: 'hidden' }],
    ['rules_not_accepted', { key: 'rules' }],
    ['consent_required', { field: 'consent', key: 'consent' }],
    ['staff_account_cannot_be_member', { key: 'staff' }],
    ['TypeError: Network request failed', { key: 'offline' }],
    ['Failed to fetch', { key: 'offline' }],
    ['new row violates row-level security policy for table "listings"', { key: 'generic' }],
    ['new row for relation "listings" violates check constraint "children_consistent"', { key: 'generic' }],
  ])('maps %s', (message, expected) => {
    expect(saveError(new Error(message))).toEqual(expected);
  });

  it.each([
    ['listings_title_check', 'title', 'titleLength'],
    ['listings_about_check', 'about', 'tooLong'],
    ['listings_looking_for_check', 'lookingFor', 'tooLong'],
    ['listings_country_code_check', 'country', 'country'],
    ['listings_city_check', 'city', 'city'],
    ['listings_target_country_code_check', 'targetCountry', 'country'],
    ['listings_target_city_check', 'targetCity', 'tooLong'],
    ['listings_photo_paths_check', 'photos', 'tooManyPhotos'],
  ])('puts a refused %s under its field', (constraint, field, key) => {
    expect(saveError(new Error(`new row for relation "listings" violates check constraint "${constraint}"`))).toEqual({ field, key });
  });

  it('treats anything that is not an error as the generic one', () => {
    expect(saveError('boom')).toEqual({ key: 'generic' });
    expect(saveError(undefined)).toEqual({ key: 'generic' });
  });
});
