import { messages } from './messages';

export const request = messages({
  uk: {
    title: 'Запит на знайомство',
    placeholder: 'Кілька слів про себе (без контактів, до 300 символів)',
    contactWarning: 'Контакти можна передати лише після відеозустрічі.',
    openProfile: 'Відкрити мій профіль',
    sent: 'Запит надіслано. Якщо його відхилять, кредит повернеться.',
    sentFree: 'Запит надіслано.',
    errors: {
      contact_info_not_allowed: 'Приберіть контакти з повідомлення: їх можна передати після відеозустрічі.',
      rate_limited: 'На сьогодні ліміт запитів вичерпано.',
      insufficient_credits: 'Потрібен кредит, щоб надіслати запит.',
      request_exists: 'Ви вже надіслали запит на це оголошення.',
      verification_required: 'Спершу пройдіть перевірку селфі.',
      profile_incomplete: 'Додайте ім’я у профілі.',
      listing_unavailable: 'Оголошення більше недоступне.',
      message_required: 'Напишіть хоча б кілька слів про себе.',
    },
  },
  en: {
    title: 'Request to meet',
    placeholder: 'A few words about you (no contact details, up to 300 characters)',
    contactWarning: 'Contact details can be shared only after the video meeting.',
    openProfile: 'Open my profile',
    sent: 'Request sent. If it is declined, your credit comes back.',
    sentFree: 'Request sent.',
    errors: {
      contact_info_not_allowed: 'Please remove contact details: you can share them after the video meeting.',
      rate_limited: 'You have reached today’s request limit.',
      insufficient_credits: 'You need a credit to send a request.',
      request_exists: 'You have already sent a request for this listing.',
      verification_required: 'Please complete the selfie check first.',
      profile_incomplete: 'Add a name to your profile.',
      listing_unavailable: 'This listing is no longer available.',
      message_required: 'Write at least a few words about yourself.',
    },
  },
});
