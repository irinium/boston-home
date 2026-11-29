import { messages } from './messages';

export const showcase = messages({
  uk: {
    title: 'Оголошення',
    empty: 'Поки що немає оголошень за цими фільтрами.',
    guestBanner: 'Фото та місце на мапі видно після входу й додавання фото профілю.',
    filters: 'Фільтри',
    withChildren: 'З дітьми',
    noPets: 'Без тварин',
    noSmoking: 'Не курить',
    country: 'Країна (код, напр. UA, PL)',
  },
  en: {
    title: 'Listings',
    empty: 'No listings match these filters yet.',
    guestBanner: 'Photos and map locations are visible after you sign in and add a profile photo.',
    filters: 'Filters',
    withChildren: 'With children',
    noPets: 'No pets',
    noSmoking: 'Non-smoker',
    country: 'Country (code, e.g. UA, PL)',
  },
});
