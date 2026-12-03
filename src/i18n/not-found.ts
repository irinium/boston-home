import { messages } from './messages';

export const notFound = messages({
  uk: {
    title: 'Сторінку не знайдено',
    body: 'Такої сторінки немає. Можливо, посилання застаріло або в адресі помилка.',
    back: 'До оголошень',
  },
  en: {
    title: 'Page not found',
    body: 'This page does not exist. The link may be out of date, or the address may have a typo.',
    back: 'Back to listings',
  },
});
