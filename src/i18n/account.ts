import { messages } from './messages';

export const account = messages({
  uk: {
    title: 'Мій профіль',
    verification: {
      unverified: 'Не перевірено',
      pending: 'Перевірка триває',
      verified: 'Перевірено',
      rejected: 'Перевірку не пройдено',
    },
    photo: 'Фото профілю',
    photoWhy: 'Його бачать лише ті, кому ви надіслали запит. Фото необов’язкове, але з ним вам охочіше відповідатимуть.',
    addPhoto: 'Додати фото профілю',
    changePhoto: 'Змінити фото',
    photoError: 'Не вдалося завантажити фото. Спробуйте ще раз.',
    credits: 'Кредити',
    myListing: 'Моє оголошення',
    delete: 'Видалити акаунт',
    deleteConfirm: 'Акаунт і всі дані буде видалено назавжди.',
  },
  en: {
    title: 'My profile',
    verification: {
      unverified: 'Not verified',
      pending: 'Check in progress',
      verified: 'Verified',
      rejected: 'Check failed',
    },
    photo: 'Profile photo',
    photoWhy: 'Only people you send a request to can see it. It is optional, but women reply more readily when they can see you.',
    addPhoto: 'Add a profile photo',
    changePhoto: 'Change photo',
    photoError: 'Could not upload the photo. Please try again.',
    credits: 'Credits',
    myListing: 'My listing',
    delete: 'Delete account',
    deleteConfirm: 'Your account and all data will be deleted permanently.',
  },
});
