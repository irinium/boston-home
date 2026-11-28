import { addCodes, MAX_HIDDEN_COUNTRIES, parseCountryCodes, removeCode, sameCodes } from './countries';

it('reads codes in any case and separator, without duplicates', () => {
  expect(parseCountryCodes(' ru, by;Ua  ru\nBY ')).toEqual({ codes: ['RU', 'BY', 'UA'], invalid: [] });
});

it('reports what is not a two-letter code', () => {
  expect(parseCountryCodes('RU, Russia, B1, x')).toEqual({ codes: ['RU'], invalid: ['RUSSIA', 'B1', 'X'] });
  expect(parseCountryCodes('  ')).toEqual({ codes: [], invalid: [] });
});

it('adds within the limit and removes codes', () => {
  expect(addCodes(['RU'], ['BY', 'RU'])).toEqual(['RU', 'BY']);
  const full = Array.from({ length: MAX_HIDDEN_COUNTRIES }, (_, i) => `A${String.fromCharCode(65 + (i % 26))}`);
  expect(addCodes(full, ['ZZ'])).toHaveLength(MAX_HIDDEN_COUNTRIES);
  expect(removeCode(['RU', 'BY'], 'RU')).toEqual(['BY']);
});

it('compares lists ignoring order', () => {
  expect(sameCodes(['RU', 'BY'], ['BY', 'RU'])).toBe(true);
  expect(sameCodes(['RU'], ['BY'])).toBe(false);
  expect(sameCodes(['RU'], ['RU', 'BY'])).toBe(false);
});
