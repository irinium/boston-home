import { messages } from './messages';

export const legal = messages({
  uk: {
    privacyTitle: 'Політика конфіденційності',
    termsTitle: 'Умови користування',
    updated: 'Оновлено: {{date}}',
    draftNotice: 'Чернетка: текст ще чекає юридичної перевірки і може змінитися.',
    signInNotice: 'Входячи, ви приймаєте Умови користування і Політику конфіденційності.',
    section: 'Приватність і умови',
    export: 'Експортувати мої дані',
    exportHint: 'Файл JSON з усім, що ми зберігаємо про вас. Посилання на фото в ньому діють одну годину.',
    exporting: 'Готуємо ваші дані…',
    exportDone: 'Ваші дані готові.',
    exportError: 'Не вдалося експортувати дані. Спробуйте ще раз.',
  },
  en: {
    privacyTitle: 'Privacy Policy',
    termsTitle: 'Terms of Use',
    updated: 'Last updated: {{date}}',
    draftNotice: 'Draft: this text is waiting for legal review and may change.',
    signInNotice: 'By signing in you accept the Terms of Use and the Privacy Policy.',
    section: 'Privacy and terms',
    export: 'Export my data',
    exportHint: 'A JSON file with everything we store about you. Photo links in it work for one hour.',
    exporting: 'Preparing your data…',
    exportDone: 'Your data is ready.',
    exportError: 'Could not export your data. Please try again.',
  },
});
