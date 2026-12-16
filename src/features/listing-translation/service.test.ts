import { TranslationCache } from './domain';
import type { Translator } from './ports';
import { resolveTranslation, translateListing } from './service';

const listing = { id: 'l1', texts: { title: 'Spokojny dom', about: '', looking_for: 'Ktoś miły' } };

const translator = (overrides: Partial<Translator> = {}): jest.Mocked<Translator> => ({
  detect: jest.fn(async () => ({ language: 'pl', confidence: 0.98 })),
  availability: jest.fn(async () => 'installed' as const),
  translate: jest.fn(async (texts: string[]) => texts.map((text) => `uk:${text}`)),
  ...overrides,
} as jest.Mocked<Translator>);

it('translates the non-empty texts when the languages are installed, and caches them', async () => {
  const cache = new TranslationCache();
  const t = translator();
  expect(await resolveTranslation(listing, 'uk', t, cache)).toEqual({
    kind: 'translated',
    texts: { title: 'uk:Spokojny dom', looking_for: 'uk:Ktoś miły' },
  });
  expect(t.detect).toHaveBeenCalledWith('Spokojny dom\nKtoś miły');
  expect(t.translate).toHaveBeenCalledWith(['Spokojny dom', 'Ktoś miły'], 'pl', 'uk', false);

  // Second time: from the cache, the translator is not asked again.
  const again = translator();
  expect(await resolveTranslation(listing, 'uk', again, cache)).toEqual({
    kind: 'translated',
    texts: { title: 'uk:Spokojny dom', looking_for: 'uk:Ktoś miły' },
  });
  expect(again.detect).not.toHaveBeenCalled();
});

it('offers a translation when the language must be downloaded', async () => {
  const t = translator({ availability: jest.fn(async () => 'downloadable' as const) });
  expect(await resolveTranslation(listing, 'uk', t, new TranslationCache())).toEqual({ kind: 'offer', source: 'pl' });
  expect(t.translate).not.toHaveBeenCalled();
});

it('shows the original when there is nothing to translate or anything fails', async () => {
  const cache = new TranslationCache();
  const empty = { id: 'l2', texts: { title: ' ', about: '', looking_for: '' } };
  expect(await resolveTranslation(empty, 'uk', translator(), cache)).toEqual({ kind: 'none' });
  expect(await resolveTranslation(listing, 'uk', translator({ detect: jest.fn(async () => null) }), cache)).toEqual({ kind: 'none' });
  expect(
    await resolveTranslation(listing, 'uk', translator({ detect: jest.fn(async () => ({ language: 'uk', confidence: 1 })) }), cache),
  ).toEqual({ kind: 'none' });
  expect(
    await resolveTranslation(listing, 'uk', translator({ availability: jest.fn(async () => 'unsupported' as const) }), cache),
  ).toEqual({ kind: 'none' });
  expect(
    await resolveTranslation(listing, 'uk', translator({ translate: jest.fn(async () => Promise.reject(new Error('notInstalled'))) }), cache),
  ).toEqual({ kind: 'none' });
  expect(await resolveTranslation(listing, 'uk', translator({ detect: jest.fn(() => Promise.reject(new Error('x'))) }), cache)).toEqual({
    kind: 'none',
  });
});

it('keeps the original of a field the translator left out', async () => {
  const t = translator({ translate: jest.fn(async () => ['Спокійний дім']) });
  expect(await translateListing(listing, 'pl', 'uk', t, new TranslationCache(), true)).toEqual({
    kind: 'translated',
    texts: { title: 'Спокійний дім', looking_for: 'Ktoś miły' },
  });
  expect(t.translate).toHaveBeenCalledWith(['Spokojny dom', 'Ktoś miły'], 'pl', 'uk', true);
});
