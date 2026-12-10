/** The languages the app is written in. Ukrainian first: it is the source of every text. */
export const LANGUAGES = ['uk', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each language in its own name, so she finds hers whatever the app shows now. */
export const LANGUAGE_NAMES: Record<Language, string> = { uk: 'Українська', en: 'English' };

export const isLanguage = (value: string | null | undefined): value is Language =>
  (LANGUAGES as readonly string[]).includes(value ?? '');

/**
 * Her own choice in the app wins; otherwise the first language in her phone's preferred list
 * (system language, or the per-app language in the phone's settings) that the app supports;
 * otherwise English.
 */
export function pickLanguage(saved: string | null, device: readonly (string | null | undefined)[]): Language {
  if (isLanguage(saved)) return saved;
  return device.find(isLanguage) ?? 'en';
}
