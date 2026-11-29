import { messages } from './messages';

export const consent = messages({
  uk: {
    hidden: 'Ваше оголошення приховане з пошуку й карти, доки ви не дасте цю згоду. Наявні запити й зустрічі тривають як раніше.',
    label: 'Я надаю явну згоду на обробку того, що моє оголошення розкриває про моє особисте життя',
    hint: 'Потрібно для публікації (ст. 9 GDPR). Ви можете відкликати згоду будь-коли в розділі «Мій профіль», тоді оголошення стане на паузу.',
    updateApp: 'Політика конфіденційності змінилася. Оновіть застосунок, щоб прочитати її перед публікацією.',
    given: 'Згоду на публікацію оголошення надано {{date}}.',
    withdraw: 'Відкликати згоду',
    withdrawTitle: 'Відкликати згоду?',
    withdrawWarning: 'Оголошення стане на паузу, а відкриті запити завершаться. Пізніше ви зможете опублікувати його знову з новою згодою.',
    withdrawn: 'Згоду відкликано. Оголошення на паузі.',
  },
  en: {
    hidden: 'Your listing is hidden from search and the map until you give this consent. Requests and meetings you already have go on as before.',
    label: 'I explicitly consent to the processing of what my listing reveals about my private life',
    hint: 'Needed to publish (GDPR art. 9). You can withdraw it at any time in My profile; your listing is then paused.',
    updateApp: 'The Privacy Policy has changed. Please update the app to read it before publishing.',
    given: 'Consent to publish my listing given on {{date}}.',
    withdraw: 'Withdraw consent',
    withdrawTitle: 'Withdraw your consent?',
    withdrawWarning: 'Your listing will be paused and its open requests end. You can publish again later with a new consent.',
    withdrawn: 'Consent withdrawn. Your listing is paused.',
  },
});
