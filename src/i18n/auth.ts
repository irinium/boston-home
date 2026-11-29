import { messages } from './messages';

export const auth = messages({
  uk: {
    title: 'Вхід',
    why: 'Щоб надсилати запити, потрібен акаунт. Ми не просимо телефон і документи.',
    apple: 'Увійти через Apple',
    unavailable: 'Вхід через Apple доступний на iPhone. Інші способи входу додамо незабаром.',
  },
  en: {
    title: 'Sign in',
    why: 'You need an account to send requests. We never ask for a phone number or documents.',
    apple: 'Sign in with Apple',
    unavailable: 'Sign in with Apple works on iPhone. More sign-in options are coming soon.',
  },
});
