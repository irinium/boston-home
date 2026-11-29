import { messages } from './messages';

export const requestControls = messages({
  uk: {
    title: 'Хто може надсилати запити',
    open: 'Хто може надсилати мені запити',
    intro: 'Оберіть, від кого приймати запити. Ті, хто не підходить, не бачать вашого оголошення.',
    verifiedOnly: 'Лише перевірені',
    verifiedOnlyHint: 'Учасниці, які пройшли перевірку селфі, а не лише додали фото.',
    metOnly: 'Лише зі значком «Зустрілися у відео»',
    metOnlyHint: 'Учасниці, які вже мали відеозустріч у застосунку.',
    distance: 'Відстань',
    distanceHint:
      'Від приблизного місця в її опублікованому оголошенні до вашого. Це місце вона вказує сама, тож воно не доводить, де вона живе. Місце, змінене за останні 7 днів, не враховується, а хто не має опублікованого оголошення, не підходить.',
    anywhere: 'Будь-де',
    withinKm: 'До {{km}} км',
    hiddenNote: 'З цими налаштуваннями гості й учасниці, які не підходять, не бачать вашого оголошення. Наявні запити залишаються.',
    saved: 'Збережено.',
    noListing: 'Спершу створіть оголошення.',
  },
  en: {
    title: 'Who may send requests',
    open: 'Who may send me requests',
    intro: 'Choose who may send you requests. Anyone who does not qualify does not see your listing.',
    verifiedOnly: 'Verified only',
    verifiedOnlyHint: 'Members who passed the selfie check, not only added a photo.',
    metOnly: 'Only with the “Met in video” badge',
    metOnlyHint: 'Members who have already had a video meeting in the app.',
    distance: 'Distance',
    distanceHint:
      'From the approximate place in her published listing to yours. She sets that place herself, so it is not proof of where she lives. A place changed in the last 7 days does not count, and members without a published listing do not qualify.',
    anywhere: 'Anywhere',
    withinKm: 'Within {{km}} km',
    hiddenNote: 'With these settings, guests and members who do not qualify do not see your listing. Existing requests stay.',
    saved: 'Saved.',
    noListing: 'Create your listing first.',
  },
});
