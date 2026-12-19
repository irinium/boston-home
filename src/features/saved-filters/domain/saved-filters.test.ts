import { MAX_NAME_LENGTH, parseStored, toStored, validName } from './saved-filters';

it('stores a filter set without paging or empty values', () => {
  expect(
    toStored({ country: 'UA', noPets: true, ageBands: [], languages: ['uk'], offset: 40, hasChildren: undefined, sort: 'best_match' }),
  ).toEqual({ country: 'UA', noPets: true, languages: ['uk'], sort: 'best_match' });
});

it('reopens a valid stored set', () => {
  const set = { country: 'PL', lat: 52.2, lng: 21, radiusKm: 25, sort: 'nearest', moveIn: ['asap'], living: [] };
  expect(parseStored(set)).toEqual({ country: 'PL', lat: 52.2, lng: 21, radiusKm: 25, sort: 'nearest', moveIn: ['asap'] });
  expect(parseStored({})).toEqual({});
});

it('keeps the "Met in video" filter when a set is saved and reopened', () => {
  const set = toStored({ noPets: true, metInVideo: true, sort: 'best_match' });
  expect(parseStored(JSON.parse(JSON.stringify(set)))).toEqual({ noPets: true, metInVideo: true, sort: 'best_match' });
  expect(parseStored({ metInVideo: 'yes' })).toBeNull();
});

it('drops unknown fields but rejects invalid values', () => {
  expect(parseStored({ noSmoking: true, futureFilter: 1 })).toEqual({ noSmoking: true });
  expect(parseStored({ sort: 'random' })).toBeNull();
  expect(parseStored({ country: 'ukraine' })).toBeNull();
  expect(parseStored({ ageBands: ['99_plus'] })).toBeNull();
  expect(parseStored([1])).toBeNull();
  expect(parseStored(null)).toBeNull();
});

it('rejects a half point or "nearest" without a point', () => {
  expect(parseStored({ lat: 50 })).toBeNull();
  expect(parseStored({ sort: 'nearest' })).toBeNull();
  expect(parseStored({ lat: 120, lng: 0 })).toBeNull();
});

it('validates names', () => {
  expect(validName('  Kyiv with kids ')).toBe('Kyiv with kids');
  expect(validName('   ')).toBeNull();
  expect(validName('x'.repeat(MAX_NAME_LENGTH))).toHaveLength(MAX_NAME_LENGTH);
  expect(validName('x'.repeat(MAX_NAME_LENGTH + 1))).toBeNull();
});

it('keeps the children filters and refuses bands it does not know', () => {
  expect(parseStored({ childAges: ['4_6', '13_17'], maxChildren: 2 })).toEqual({ childAges: ['4_6', '13_17'], maxChildren: 2 });
  expect(parseStored({ childAges: ['4_11'] })).toBeNull();
  expect(parseStored({ maxChildren: -1 })).toBeNull();
});
