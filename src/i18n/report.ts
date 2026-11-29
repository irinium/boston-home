import { messages } from './messages';

export const report = messages({
  uk: {
    title: 'Скарга',
    intro: 'Що сталося? Скарга анонімна. Після неї ця людина більше вас не побачить.',
    details: 'Подробиці (необов’язково)',
    submit: 'Надіслати скаргу',
    emergency: 'Якщо вам загрожує небезпека, телефонуйте 112. Ми не екстрена служба.',
    reasons: {
      is_man: 'Це чоловік',
      threat: 'Погрози',
      harassment: 'Домагання',
      stalking: 'Переслідування',
      fake: 'Фейковий профіль',
      inappropriate: 'Неприйнятний вміст',
      underage: 'Неповнолітня',
      scam: 'Шахрайство',
      other: 'Інше',
    },
  },
  en: {
    title: 'Report',
    intro: 'What happened? Reports are anonymous. After reporting, this person will no longer see you.',
    details: 'Details (optional)',
    submit: 'Send report',
    emergency: 'If you are in danger, call 112. We are not an emergency service.',
    reasons: {
      is_man: 'This is a man',
      threat: 'Threats',
      harassment: 'Harassment',
      stalking: 'Stalking',
      fake: 'Fake profile',
      inappropriate: 'Inappropriate content',
      underage: 'Under 18',
      scam: 'Scam',
      other: 'Other',
    },
  },
});
