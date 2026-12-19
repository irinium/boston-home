import type { LanguageGuess } from './domain';

export type PairAvailability = 'installed' | 'downloadable' | 'unsupported';

/** On-device language detection and translation. Nothing it gets may leave the phone. */
export type Translator = {
  detect(text: string): Promise<LanguageGuess | null>;
  availability(source: string, target: string): Promise<PairAvailability>;
  /** Same order as `texts`. `allowDownload` lets the system ask her to download language models. */
  translate(texts: string[], source: string, target: string, allowDownload: boolean): Promise<string[]>;
};
