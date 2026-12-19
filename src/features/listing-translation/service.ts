import { TRANSLATED_FIELDS, TranslationCache, detectionSample, sourceToTranslate, type ListingTexts } from './domain';
import type { Translator } from './ports';

export type ListingToTranslate = { id: string; texts: ListingTexts };

export type TranslationOutcome =
  | { kind: 'none' }
  | { kind: 'offer'; source: string }
  | { kind: 'translated'; texts: Partial<ListingTexts> };

/** The session-wide cache of translated listing texts. */
export const translationCache = new TranslationCache();

const filledFields = (texts: ListingTexts) => TRANSLATED_FIELDS.filter((field) => texts[field].trim().length > 0);

/** Translates the non-empty texts and keeps them in the cache. */
export async function translateListing(
  listing: ListingToTranslate,
  source: string,
  target: string,
  translator: Translator,
  cache: TranslationCache,
  allowDownload: boolean,
): Promise<TranslationOutcome> {
  const fields = filledFields(listing.texts);
  const translated = await translator.translate(fields.map((field) => listing.texts[field]), source, target, allowDownload);
  const texts: Partial<ListingTexts> = {};
  fields.forEach((field, i) => {
    const text = translated[i] ?? listing.texts[field];
    cache.put(listing.id, field, target, listing.texts[field], text);
    texts[field] = text;
  });
  return { kind: 'translated', texts };
}

/**
 * What to show when the listing opens: the cached translation; a fresh one when the language
 * models are on the device; an offer when they must be downloaded first; otherwise the original.
 * Any failure shows the original.
 */
export async function resolveTranslation(
  listing: ListingToTranslate,
  target: string,
  translator: Translator,
  cache: TranslationCache = translationCache,
): Promise<TranslationOutcome> {
  const fields = filledFields(listing.texts);
  if (fields.length === 0) return { kind: 'none' };
  const cached = fields.map((field) => [field, cache.get(listing.id, field, target, listing.texts[field])] as const);
  if (cached.every(([, text]) => text !== undefined)) return { kind: 'translated', texts: Object.fromEntries(cached) };
  try {
    const source = sourceToTranslate(await translator.detect(detectionSample(listing.texts)), target);
    if (!source) return { kind: 'none' };
    const availability = await translator.availability(source, target);
    if (availability === 'downloadable') return { kind: 'offer', source };
    if (availability !== 'installed') return { kind: 'none' };
    return await translateListing(listing, source, target, translator, cache, false);
  } catch {
    return { kind: 'none' };
  }
}
