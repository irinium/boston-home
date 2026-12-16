import { MIN_CONFIDENCE, TranslationCache, baseLanguage, detectionSample, sourceToTranslate } from './domain';

it('compares languages by their base tag', () => {
  expect(baseLanguage('zh-Hans')).toBe('zh');
  expect(baseLanguage('en_GB')).toBe('en');
  expect(baseLanguage('UK')).toBe('uk');
});

it('detects on all non-empty texts together', () => {
  expect(detectionSample({ title: ' Dom ', about: '', looking_for: 'Ktoś miły' })).toBe('Dom\nKtoś miły');
});

it('translates only a confident guess in another language', () => {
  expect(sourceToTranslate(null, 'uk')).toBeNull();
  expect(sourceToTranslate({ language: 'pl', confidence: MIN_CONFIDENCE - 0.01 }, 'uk')).toBeNull();
  expect(sourceToTranslate({ language: 'uk', confidence: 0.99 }, 'uk')).toBeNull();
  expect(sourceToTranslate({ language: 'en', confidence: 0.99 }, 'en-US')).toBeNull();
  expect(sourceToTranslate({ language: 'pl', confidence: MIN_CONFIDENCE }, 'uk')).toBe('pl');
  expect(sourceToTranslate({ language: 'zh-Hans', confidence: 0.95 }, 'en')).toBe('zh-Hans');
});

it('caches per listing, field and target, while the original is unchanged', () => {
  const cache = new TranslationCache();
  cache.put('l1', 'title', 'uk', 'Dom', 'Дім');
  expect(cache.get('l1', 'title', 'uk', 'Dom')).toBe('Дім');
  expect(cache.get('l1', 'title', 'en', 'Dom')).toBeUndefined();
  expect(cache.get('l1', 'about', 'uk', 'Dom')).toBeUndefined();
  expect(cache.get('l2', 'title', 'uk', 'Dom')).toBeUndefined();
  expect(cache.get('l1', 'title', 'uk', 'Nowy dom')).toBeUndefined();
});
