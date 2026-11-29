import { messages } from './messages';

export const support = messages({
  uk: {
    title: 'Допомога і підтримка',
    open: 'Допомога і підтримка',
    intro: 'Питання про акаунт, кредити чи застосунок? Напишіть нам. Кожен лист читає людина.',
    unsafeTitle: 'Якщо вам небезпечно',
    unsafeBody:
      'Якщо вам загрожує небезпека, спершу телефонуйте 112: ми не екстрена служба. Щоб поскаржитися на учасницю, відкрийте її оголошення або ваш запит і натисніть «Скарга». Серйозні скарги розглядаємо протягом 24 годин.',
    accountTitle: 'Акаунт і дані',
    accountBody: 'На екрані акаунта можна змінити профіль, вимкнути сповіщення, експортувати свої дані або видалити акаунт.',
    writeTitle: 'Напишіть нам',
    writeHint: 'Ніколи не надсилайте паролі, коди входу чи фото документів.',
    write: 'Написати листа',
    noMailApp: 'Поштовий застосунок не відкрився. Напишіть на {{email}} з будь-якої пошти.',
    notConfigured: 'У цій версії застосунку адресу підтримки ще не налаштовано.',
    mailSubject: 'Звернення до підтримки',
    mailBody: '\n\n\nВерсія застосунку: {{version}} · {{platform}}',
  },
  en: {
    title: 'Help and support',
    open: 'Help and support',
    intro: 'Questions about your account, credits or the app? Write to us. A person reads every message.',
    unsafeTitle: 'If you feel unsafe',
    unsafeBody:
      'If you are in danger, call 112 first; we are not an emergency service. To report a member, open her listing or your request and tap Report. Serious reports are reviewed within 24 hours.',
    accountTitle: 'Account and data',
    accountBody: 'On the Account screen you can change your profile, turn notifications off, export your data or delete your account.',
    writeTitle: 'Write to us',
    writeHint: 'Never send passwords, sign-in codes or photos of documents.',
    write: 'Write an email',
    noMailApp: 'No mail app opened. Write to {{email}} from any mail service.',
    notConfigured: 'The support address is not set up in this version of the app.',
    mailSubject: 'Support request',
    mailBody: '\n\n\nApp version: {{version}} · {{platform}}',
  },
});
