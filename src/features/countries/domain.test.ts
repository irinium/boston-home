import { countryName, exactCountry, isCountryCode, searchCountries } from './domain';
import { COUNTRY_NAMES } from './names';

it('names a country in English or Ukrainian and shows an unknown code as it is', () => {
  expect(countryName('UA', 'en')).toBe('Ukraine');
  expect(countryName('ua', 'uk')).toBe('Україна');
  expect(countryName('DE', 'uk-UA')).toBe('Німеччина');
  expect(countryName('QQ', 'en')).toBe('QQ');
});

it('knows real country codes only', () => {
  expect(isCountryCode('PL')).toBe(true);
  expect(isCountryCode('EU')).toBe(false);
  expect(isCountryCode('pl')).toBe(false);
  expect(isCountryCode(null)).toBe(false);
  expect(Object.keys(COUNTRY_NAMES).every((c) => /^[A-Z]{2}$/.test(c))).toBe(true);
});

it('finds countries by the start of a name in either language, sorted in the app language', () => {
  expect(searchCountries('pol', 'en')).toEqual(['PL', 'PF']); // then French Polynesia, by a word
  expect(searchCountries('Пол', 'en')).toEqual(['PL', 'PF']);
  expect(searchCountries('ні', 'uk')).toEqual(['NE', 'NG', 'NL', 'NI', 'DE', 'NU']); // Нігер, Нігерія, Нідерланди, Нікарагуа, Німеччина, Ніуе
  expect(searchCountries('  ', 'en')).toEqual([]);
});

it('puts an exact code first and then names containing a word that starts with the text', () => {
  expect(searchCountries('de', 'en')[0]).toBe('DE');
  expect(searchCountries('kingdom', 'en')).toEqual(['GB']);
});

it('ignores accents and punctuation and honours the limit', () => {
  expect(searchCountries('cote divoire', 'en')).toEqual(['CI']);
  expect(searchCountries('a', 'en', 3)).toHaveLength(3);
});

it('recognises a country typed in full, by code or by name in either language', () => {
  expect(exactCountry('pl')).toBe('PL');
  expect(exactCountry(' poland ')).toBe('PL');
  expect(exactCountry('Польща')).toBe('PL');
  expect(exactCountry('Pol')).toBeNull();
  expect(exactCountry('EU')).toBeNull();
});
