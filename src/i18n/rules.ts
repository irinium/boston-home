import { messages } from './messages';

export const rules = messages({
  uk: {
    title: 'Правила спільноти',
    intro: 'Перш ніж опублікувати оголошення чи надіслати запит, підтвердьте, що вам виповнилося 18 років, і прийміть наші правила. Вони бережуть безпеку спільноти.',
    items: {
      womenOnly: { title: 'Лише жінки', body: 'Boston Home для жінок, які шукають жінку для спільного дому і життя.' },
      adultsOnly: { title: 'Від 18 років', body: 'Вам має бути щонайменше 18 років.' },
      noCommerce: { title: 'Без комерції', body: 'Жодних продажів, реклами, платних послуг чи прохань про гроші.' },
      noInsults: { title: 'Без образ', body: 'Будьте шанобливі. Образи, погрози й переслідування ведуть до призупинення.' },
      noChildFaces: { title: 'Без фото облич дітей', body: 'Ніколи не завантажуйте фото, на яких видно обличчя дитини.' },
    },
    confirmAdult: 'Я підтверджую, що мені виповнилося 18 років',
    confirmRules: 'Я приймаю правила спільноти',
    accept: 'Прийняти і продовжити',
    updateApp: 'Правила змінилися. Оновіть застосунок, щоб прочитати і прийняти їх.',
  },
  en: {
    title: 'Community rules',
    intro: 'Before you publish a listing or send a request, please confirm that you are 18 or older and accept our rules. They keep the community safe.',
    items: {
      womenOnly: { title: 'Women only', body: 'Boston Home is for women looking for a woman to share a home and life with.' },
      adultsOnly: { title: '18 and over', body: 'You must be at least 18 years old.' },
      noCommerce: { title: 'No commerce', body: 'No selling, advertising, paid services or requests for money.' },
      noInsults: { title: 'No insults', body: 'Be respectful. Insults, threats and harassment lead to suspension.' },
      noChildFaces: { title: 'No photos of children’s faces', body: 'Never upload photos where a child’s face can be seen.' },
    },
    confirmAdult: 'I confirm that I am 18 or older',
    confirmRules: 'I accept the community rules',
    accept: 'Accept and continue',
    updateApp: 'The rules have changed. Please update the app to read and accept them.',
  },
});
