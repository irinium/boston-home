import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { emailLocale, saveEmailSettings } from './api';

/** Emails are written in the app's language: saved whenever she is signed in and it changes. */
export function useEmailLocale(userId: string | undefined, save = saveEmailSettings) {
  const { i18n } = useTranslation();
  const locale = emailLocale(i18n.language);
  useEffect(() => {
    if (!userId) return;
    // Best effort: the next launch tries again.
    save({ locale }).catch(() => {});
  }, [userId, locale, save]);
}
