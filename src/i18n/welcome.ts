import { messages } from './messages';

export const welcome = messages({
  uk: {
    logo: 'Boston Home: дві ластівки',
    headline: 'Спільний дім починається з розмови.',
    intro: 'Лише для жінок. Ми не просимо телефон чи документи, а точну адресу не бачить ніхто.',
    browse: 'Переглянути оголошення',
    signIn: 'Увійти',
    stepsLabel: 'Як це працює',
    step: 'Крок {{n}} з 3',
    steps: {
      listing: {
        title: 'Оголошення',
        text: 'Розкажи про себе і про побут, який тобі пасує: діти, тварини, звички.',
      },
      request: {
        title: 'Запит',
        text: 'Напиши тій, з ким хочеш жити. Контакти й посилання в запиті ми не пропускаємо.',
      },
      meeting: {
        title: 'Відеозустріч',
        text: 'Познайомтеся у відео в застосунку. Контактами обмінюєтеся лише після неї.',
      },
    },
  },
  en: {
    logo: 'Boston Home: two swallows',
    headline: 'A shared home starts with a conversation.',
    intro: 'For women only. We never ask for a phone number or documents, and nobody sees your exact address.',
    browse: 'Browse listings',
    signIn: 'Sign in',
    stepsLabel: 'How it works',
    step: 'Step {{n}} of 3',
    steps: {
      listing: {
        title: 'Listing',
        text: 'Tell others about yourself and the home life that suits you: children, pets, habits.',
      },
      request: {
        title: 'Request',
        text: 'Write to the woman you would like to live with. We hold back contacts and links in requests.',
      },
      meeting: {
        title: 'Video meeting',
        text: 'Meet in a video call in the app. You swap contacts only after it.',
      },
    },
  },
});
