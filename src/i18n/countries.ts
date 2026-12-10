import { messages } from './messages';

export const countries = messages({
  uk: {
    placeholder: 'Почніть вводити назву країни',
    noMatch: 'Такої країни не знайшли.',
  },
  en: {
    placeholder: 'Start typing a country name',
    noMatch: 'No country matches.',
  },
});
