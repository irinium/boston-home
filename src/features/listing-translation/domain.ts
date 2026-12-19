/** The listing texts shown translated on the listing screen. */
export const TRANSLATED_FIELDS = ['title', 'about', 'looking_for'] as const;
export type TranslatedField = (typeof TRANSLATED_FIELDS)[number];
export type ListingTexts = Record<TranslatedField, string>;

export type LanguageGuess = { language: string; confidence: number };

/** Below this probability the detected language is a guess, and the original is shown. */
export const MIN_CONFIDENCE = 0.9;

/** "zh-Hans" → "zh", "en_GB" → "en". */
export const baseLanguage = (tag: string): string => tag.toLowerCase().split(/[-_]/)[0];

/** All non-empty texts together: one listing is written in one language, and more text detects better. */
export const detectionSample = (texts: ListingTexts): string =>
  TRANSLATED_FIELDS.map((field) => texts[field].trim()).filter(Boolean).join('\n');

/**
 * The language to translate from, or null to show the original: nothing detected, a low
 * confidence, or the text is already in the app's language.
 */
export function sourceToTranslate(guess: LanguageGuess | null, target: string): string | null {
  if (!guess || guess.confidence < MIN_CONFIDENCE) return null;
  if (baseLanguage(guess.language) === baseLanguage(target)) return null;
  return guess.language;
}

/**
 * Translations kept in memory for the session, per listing, field and target language. An entry
 * counts only while the original is unchanged, so an edited listing is translated again.
 */
export class TranslationCache {
  private readonly entries = new Map<string, { original: string; translated: string }>();

  private static key(listingId: string, field: TranslatedField, target: string) {
    return `${listingId}\u0000${field}\u0000${target}`;
  }

  get(listingId: string, field: TranslatedField, target: string, original: string): string | undefined {
    const entry = this.entries.get(TranslationCache.key(listingId, field, target));
    return entry && entry.original === original ? entry.translated : undefined;
  }

  put(listingId: string, field: TranslatedField, target: string, original: string, translated: string) {
    this.entries.set(TranslationCache.key(listingId, field, target), { original, translated });
  }
}
