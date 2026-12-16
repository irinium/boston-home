import { detectLanguage, pairAvailability, translateTexts } from '../../../modules/on-device-translation';

import { nativeTranslator } from './native';

jest.mock('../../../modules/on-device-translation', () => ({
  detectLanguage: jest.fn(() => ({ language: 'pl', confidence: 0.9 })),
  pairAvailability: jest.fn(async () => 'installed'),
  translateTexts: jest.fn(async () => ['Дім']),
}));

it('passes calls to the local module', async () => {
  expect(await nativeTranslator.detect('Dom')).toEqual({ language: 'pl', confidence: 0.9 });
  expect(detectLanguage).toHaveBeenCalledWith('Dom');
  expect(await nativeTranslator.availability('pl', 'uk')).toBe('installed');
  expect(pairAvailability).toHaveBeenCalledWith('pl', 'uk');
  expect(await nativeTranslator.translate(['Dom'], 'pl', 'uk', false)).toEqual(['Дім']);
  expect(translateTexts).toHaveBeenCalledWith(['Dom'], 'pl', 'uk', false);
});
