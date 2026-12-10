import { messages } from './messages';

export const request = messages({
  uk: {
    title: 'Запит на знайомство',
    placeholder: 'Кілька слів про себе (без контактів, до 300 символів)',
    contactWarning: 'Контакти можна передати лише після відеозустрічі.',
    sent: 'Запит надіслано. Якщо його відхилять, кредит повернеться.',
    errors: {
      contact_info_not_allowed: 'Приберіть контакти з повідомлення: їх можна передати після відеозустрічі.',
      rate_limited: 'На сьогодні ліміт запитів вичерпано.',
      insufficient_credits: 'Потрібен кредит, щоб надіслати запит.',
      request_exists: 'Ви вже надіслали запит на це оголошення.',
      verification_required: 'Спершу додайте фото профілю.',
      photo_pending: 'Ваше фото профілю ще на перевірці. Надіслати запит можна після схвалення.',
      profile_incomplete: 'Додайте ім’я та фото у профілі.',
      listing_unavailable: 'Оголошення більше недоступне.',
    },
  },
  en: {
    title: 'Request to meet',
    placeholder: 'A few words about you (no contact details, up to 300 characters)',
    contactWarning: 'Contact details can be shared only after the video meeting.',
    sent: 'Request sent. If it is declined, your credit comes back.',
    errors: {
      contact_info_not_allowed: 'Please remove contact details: you can share them after the video meeting.',
      rate_limited: 'You have reached today’s request limit.',
      insufficient_credits: 'You need a credit to send a request.',
      request_exists: 'You have already sent a request for this listing.',
      verification_required: 'Please add a profile photo first.',
      photo_pending: 'Your profile photo is still being reviewed. You can send requests once it is approved.',
      profile_incomplete: 'Add a name and a photo to your profile.',
      listing_unavailable: 'This listing is no longer available.',
    },
  },
});
