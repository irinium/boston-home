import { messages } from './messages';

export const editor = messages({
  uk: {
    title: 'Моє оголошення',
    titleField: 'Заголовок',
    about: 'Про мене',
    lookingFor: 'Кого шукаю, умови',
    country: 'Країна',
    city: 'Місто',
    hasChildren: 'У мене є діти',
    childrenCount: 'Скільки дітей',
    publish: 'Опублікувати',
    saveDraft: 'Зберегти чернетку',
    pause: 'Призупинити оголошення',
    pauseTitle: 'Призупинити оголошення?',
    pauseWarning: 'Усі запити до вашого оголошення закриються, зокрема прийняті й заброньовані зустрічі, а учасницям, які їх надіслали, повернуться кредити. Цю дію не можна скасувати. Пізніше оголошення можна опублікувати знову.',
    pauseWarningFree:
      'Усі запити до вашого оголошення закриються, зокрема прийняті й заброньовані зустрічі. Цю дію не можна скасувати. Пізніше оголошення можна опублікувати знову.',
    needsVerification: 'Опублікувати можна після того, як додасте фото профілю. Поки що збережіть чернетку.',
    photosNote: 'Фото без дітей. Метадані (зокрема геолокацію) прибираємо автоматично.',
    addPhoto: 'Додати фото',
  },
  en: {
    title: 'My listing',
    titleField: 'Title',
    about: 'About me',
    lookingFor: 'Who I’m looking for, my conditions',
    country: 'Country',
    city: 'City',
    hasChildren: 'I have children',
    childrenCount: 'Number of children',
    publish: 'Publish',
    saveDraft: 'Save draft',
    pause: 'Pause listing',
    pauseTitle: 'Pause your listing?',
    pauseWarning: 'All requests to your listing will be closed, including accepted ones and booked meetings, and the women who sent them get their credits back. This cannot be undone. You can publish the listing again later.',
    pauseWarningFree:
      'All requests to your listing will be closed, including accepted ones and booked meetings. This cannot be undone. You can publish the listing again later.',
    needsVerification: 'You can publish once you add a profile photo. Save a draft for now.',
    photosNote: 'No photos of children. We remove photo metadata (including location) automatically.',
    addPhoto: 'Add photo',
  },
});
