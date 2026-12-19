import { useEffect, useRef, useState } from 'react';

import type { ListingTexts, TranslatedField } from './domain';
import { nativeTranslator } from './native';
import type { Translator } from './ports';
import { resolveTranslation, translateListing, translationCache, type ListingToTranslate } from './service';

type State =
  | { kind: 'none' }
  | { kind: 'offer'; source: string }
  | { kind: 'working'; source: string }
  | { kind: 'translated'; texts: Partial<ListingTexts> };

export type ListingTranslation = {
  /** What to show for a field: the translation, unless she chose the original. */
  text(field: TranslatedField, original: string): string;
  /** none: no control; offer: a Translate button (models to download); working; toggle: original/translation. */
  control: 'none' | 'offer' | 'working' | 'toggle';
  showingOriginal: boolean;
  toggle(): void;
  /** After she taps Translate: the system asks to download the language, then the texts are translated. */
  request(): void;
};

/** Listing texts in the app's language, translated on the device. Null listing: nothing to do. */
export function useListingTranslation(
  listing: ListingToTranslate | null,
  target: string,
  translator: Translator = nativeTranslator,
): ListingTranslation {
  const id = listing?.id;
  const title = listing?.texts.title ?? '';
  const about = listing?.texts.about ?? '';
  const lookingFor = listing?.texts.looking_for ?? '';
  // A new listing, edited text or another app language starts over from the original.
  const key = id === undefined ? null : JSON.stringify([id, title, about, lookingFor, target]);
  const latestKey = useRef(key);
  const [stored, setStored] = useState<{ key: string | null; state: State; showingOriginal: boolean }>({
    key: null,
    state: { kind: 'none' },
    showingOriginal: false,
  });
  const current = stored.key === key ? stored : { key, state: { kind: 'none' } as State, showingOriginal: false };
  const { state, showingOriginal } = current;

  // Only the answer for the listing and language on the screen now is kept.
  const settle = (forKey: string | null, next: State) => {
    if (latestKey.current === forKey) setStored({ key: forKey, state: next, showingOriginal: false });
  };

  useEffect(() => {
    latestKey.current = key;
    if (id === undefined) return;
    resolveTranslation({ id, texts: { title, about, looking_for: lookingFor } }, target, translator).then((outcome) => {
      if (latestKey.current === key) setStored({ key, state: outcome, showingOriginal: false });
    });
  }, [key, id, title, about, lookingFor, target, translator]);

  const request = () => {
    if (state.kind !== 'offer' || !listing) return;
    const { source } = state;
    settle(key, { kind: 'working', source });
    translateListing(listing, source, target, translator, translationCache, true)
      .catch(() => ({ kind: 'offer' as const, source }))
      .then((outcome) => settle(key, outcome));
  };

  return {
    text: (field, original) =>
      state.kind === 'translated' && !showingOriginal ? (state.texts[field] ?? original) : original,
    control: state.kind === 'translated' ? 'toggle' : state.kind,
    showingOriginal,
    toggle: () => setStored({ ...current, showingOriginal: !showingOriginal }),
    request,
  };
}
