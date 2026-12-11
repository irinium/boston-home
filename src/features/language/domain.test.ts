import { isLanguage, pickLanguage } from './domain';

describe('pickLanguage', () => {
  it('keeps her own choice over the phone language', () => {
    expect(pickLanguage('en', ['uk'])).toBe('en');
  });

  it('takes the first supported language from the phone list', () => {
    expect(pickLanguage(null, ['de', null, 'uk', 'en'])).toBe('uk');
  });

  it('ignores a saved value the app no longer supports', () => {
    expect(pickLanguage('fr', ['en'])).toBe('en');
  });

  it('falls back to English', () => {
    expect(pickLanguage(null, ['pl', undefined])).toBe('en');
    expect(pickLanguage(null, [])).toBe('en');
  });
});

it('knows its languages', () => {
  expect(isLanguage('uk')).toBe(true);
  expect(isLanguage('de')).toBe(false);
  expect(isLanguage(null)).toBe(false);
});
