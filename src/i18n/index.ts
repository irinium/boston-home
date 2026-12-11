import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import { LANGUAGES, pickLanguage, readSavedLanguage } from '@/features/language';

import { en, uk } from './texts';

export const supportedLanguages = LANGUAGES;

const i18n = createInstance();

i18n.use(initReactI18next).init({
  resources: { uk: { translation: uk }, en: { translation: en } },
  lng: pickLanguage(
    readSavedLanguage(),
    getLocales().map((l) => l.languageCode),
  ),
  fallbackLng: 'en',
  // React already escapes text; nothing here is rendered as HTML.
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
