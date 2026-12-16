import { EMPTY_DRAFT } from '@/lib/draft';

import { PREVIEW_ID, previewListing } from './preview';

const owner = { age_band: '35_44' as const, languages: ['uk', 'en'] };

it('shows the draft as the search row others would get', () => {
  const item = previewListing(
    {
      ...EMPTY_DRAFT,
      title: 'A calm home',
      about: 'About me',
      looking_for: 'Someone kind',
      country_code: 'it',
      city: 'Roma',
      target_country_code: ' pl ',
      target_city: ' Kraków ',
      has_children: true,
      children_count: 2,
      children_age_bands: ['4_11'],
      pets: ['cat'],
      smoking: 'no',
      photo_paths: ['me/a.jpg', 'me/b.jpg'],
    },
    owner,
  );
  expect(item).toMatchObject({
    id: PREVIEW_ID,
    title: 'A calm home',
    about: 'About me',
    looking_for: 'Someone kind',
    country_code: 'IT',
    city: 'Roma',
    target_country_code: 'PL',
    target_city: 'Kraków',
    has_children: true,
    children_count: 2,
    children_age_bands: ['4_11'],
    pets: ['cat'],
    smoking: 'no',
    age_band: '35_44',
    languages: ['uk', 'en'],
    photo_count: 2,
    photo_paths: ['me/a.jpg', 'me/b.jpg'],
  });
});

it('leaves viewer-dependent values and an empty target place out', () => {
  const item = previewListing({ ...EMPTY_DRAFT, target_country_code: ' ', target_city: '  ' }, { age_band: null, languages: [] });
  expect(item).toMatchObject({
    target_country_code: null,
    target_city: null,
    age_band: null,
    distance_band: null,
    match_percent: null,
    met_in_video: null,
    photo_count: 0,
  });
});
