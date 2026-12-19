import { detectLanguage, pairAvailability, translateTexts } from '../../../modules/on-device-translation';

import type { Translator } from './ports';

/** Adapter: the local module `modules/on-device-translation` (iOS 18+; elsewhere unsupported). */
export const nativeTranslator: Translator = {
  detect: async (text) => detectLanguage(text),
  availability: pairAvailability,
  translate: translateTexts,
};
