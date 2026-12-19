import { messages } from './messages';

export const requestSender = messages({
  uk: {
    noName: 'Без імені',
    photo: 'Фото {{name}}',
    noPhoto: 'Без фото',
    missing: 'Ще символів: {{count}}',
    hint: 'Напишіть кілька слів про себе: власниця бачить ваше повідомлення й картку з фото, віком і містом.',
  },
  en: {
    noName: 'No name',
    photo: 'Photo of {{name}}',
    noPhoto: 'No photo',
    missing: 'Characters still needed: {{count}}',
    hint: 'Write a few words about yourself: the owner sees your message and a card with your photo, age and city.',
  },
});
