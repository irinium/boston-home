import { messages } from './messages';

export const listing = messages({
  uk: {
    children: { yes: 'Є діти', no: 'Без дітей' },
    lookingFor: 'Кого шукаю',
    about: 'Про мене',
    liveNow: 'Живу зараз',
    liveTogether: 'Пропоную жити',
    sendRequest: 'Хочу познайомитися',
    report: 'Поскаржитися',
    block: 'Заблокувати',
    distance: {
      lt_10: 'до 10 км',
      '10_25': '10–25 км',
      '25_50': '25–50 км',
      '50_100': '50–100 км',
      '100_plus': 'понад 100 км',
    },
  },
  en: {
    children: { yes: 'Has children', no: 'No children' },
    lookingFor: 'Looking for',
    about: 'About me',
    liveNow: 'Lives in',
    liveTogether: 'Proposes to live in',
    sendRequest: 'I’d like to meet',
    report: 'Report',
    block: 'Block',
    distance: {
      lt_10: 'under 10 km',
      '10_25': '10–25 km',
      '25_50': '25–50 km',
      '50_100': '50–100 km',
      '100_plus': 'over 100 km',
    },
  },
});
