import { act, renderHook, waitFor } from '@testing-library/react-native';

import type { Translator } from './ports';
import { useListingTranslation } from './use-listing-translation';

jest.mock('./native', () => ({ nativeTranslator: { detect: jest.fn(async () => null) } }));

const listing = (id: string) => ({ id, texts: { title: 'Spokojny dom', about: '', looking_for: '' } });

it('drops a late answer for a language that is no longer on the screen', async () => {
  let finishFirst: (texts: string[]) => void = () => {};
  const translator: Translator = {
    detect: async () => ({ language: 'pl', confidence: 0.99 }),
    availability: async () => 'installed',
    translate: jest.fn((_texts: string[], _source: string, target: string) =>
      target === 'uk' ? new Promise<string[]>((resolve) => (finishFirst = resolve)) : Promise.resolve(['Calm home'])),
  };
  const { result, rerender } = await renderHook(
    ({ target }: { target: string }) => useListingTranslation(listing('h1'), target, translator),
    { initialProps: { target: 'uk' } },
  );
  await waitFor(() => expect(translator.translate).toHaveBeenCalledTimes(1));
  await rerender({ target: 'en' });
  await waitFor(() => expect(result.current.text('title', 'Spokojny dom')).toBe('Calm home'));
  await act(async () => finishFirst(['Спокійний дім']));
  expect(result.current.text('title', 'Spokojny dom')).toBe('Calm home');
});

it('does nothing without a listing and uses the device translator by default', async () => {
  const { result } = await renderHook(() => useListingTranslation(null, 'uk'));
  expect(result.current.control).toBe('none');
  await act(async () => result.current.request());
  expect(result.current.text('title', 'Dom')).toBe('Dom');
  const withListing = await renderHook(() => useListingTranslation(listing('h2'), 'uk'));
  await act(async () => {});
  expect(withListing.result.current.control).toBe('none');
});
