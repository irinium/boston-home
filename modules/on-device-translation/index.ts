// A local Expo module: language detection and translation on the device (Apple NaturalLanguage and
// Translation, iOS 18+). The text never leaves the phone. Elsewhere (Android, web, Expo Go, older
// iOS, tests) it reports unsupported and the app shows the original text.
import { requireOptionalNativeModule } from 'expo';

export type LanguageGuess = { language: string; confidence: number };
export type PairAvailability = 'installed' | 'downloadable' | 'unsupported';

type TranslationNative = {
  isSupported: boolean;
  detectLanguage(text: string): LanguageGuess | null;
  availability(source: string, target: string): Promise<PairAvailability>;
  translate(texts: string[], source: string, target: string, allowDownload: boolean): Promise<string[]>;
};

const native = requireOptionalNativeModule<TranslationNative>('BostonTranslation');

export const isTranslationSupported = (): boolean => native?.isSupported === true;

export function detectLanguage(text: string): LanguageGuess | null {
  if (!isTranslationSupported()) return null;
  return native!.detectLanguage(text);
}

export async function pairAvailability(source: string, target: string): Promise<PairAvailability> {
  if (!isTranslationSupported()) return 'unsupported';
  return native!.availability(source, target);
}

export async function translateTexts(texts: string[], source: string, target: string, allowDownload: boolean): Promise<string[]> {
  if (!isTranslationSupported()) throw new Error('translation_unsupported');
  return native!.translate(texts, source, target, allowDownload);
}
