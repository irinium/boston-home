import { messages } from './messages';

export const emails = messages({
  uk: {
    requests: 'Листи про нові запити',
    hint: 'У листах немає імен і повідомлень. Чеки й важливі повідомлення про акаунт надсилаються завжди.',
    error: 'Не вдалося зберегти. Спробуйте ще раз.',
  },
  en: {
    requests: 'Email me about new requests',
    hint: 'Emails never show names or messages. Receipts and account notices are always sent.',
    error: 'Could not save. Please try again.',
  },
});
