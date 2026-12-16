import { EMPTY_DRAFT } from '@/lib/draft';

import { firstErrorField, listingErrors } from './validation';

const VALID = { ...EMPTY_DRAFT, title: 'A calm home', country_code: 'it', city: 'Roma' };

describe('listingErrors', () => {
  it('accepts a listing with a title, a country and a city', () => {
    expect(listingErrors(VALID)).toEqual({});
    expect(listingErrors({ ...VALID, target_country_code: 'pl', target_city: 'Kraków' })).toEqual({});
  });

  it('names each field the database would refuse', () => {
    expect(listingErrors(EMPTY_DRAFT)).toEqual({ title: 'titleLength', country: 'country', city: 'city' });
    expect(
      listingErrors({
        ...VALID,
        title: '  ab  ',
        about: 'x'.repeat(2001),
        looking_for: 'x'.repeat(2001),
        country_code: 'Italy',
        city: '   ',
        target_country_code: 'Poland',
        target_city: 'x'.repeat(81),
        photo_paths: ['a', 'b', 'c', 'd'],
      }),
    ).toEqual({
      title: 'titleLength',
      about: 'tooLong',
      lookingFor: 'tooLong',
      country: 'country',
      city: 'city',
      targetCountry: 'country',
      targetCity: 'tooLong',
      photos: 'tooManyPhotos',
    });
    expect(listingErrors({ ...VALID, title: 'x'.repeat(81), city: 'x'.repeat(81) })).toEqual({ title: 'titleLength', city: 'city' });
  });
});

it('firstErrorField follows the order on screen', () => {
  expect(firstErrorField({})).toBeUndefined();
  expect(firstErrorField({ consent: 'consent', city: 'city', country: 'country' })).toBe('country');
});
