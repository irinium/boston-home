import { messages } from './messages';

export const notifications = messages({
  uk: {
    channel: 'Запити й зустрічі',
    toggle: 'Push-сповіщення',
    why: 'Короткі сповіщення про запити й зустрічі. Вони ніколи не показують імен чи деталей: їх видно лише в застосунку.',
    denied: 'Сповіщення для Boston Home вимкнено в налаштуваннях телефона.',
    unavailable: 'Push-сповіщення недоступні в цій версії застосунку.',
    error: 'Не вдалося змінити налаштування. Спробуйте ще раз.',
    openSettings: 'Відкрити налаштування',
  },
  en: {
    channel: 'Requests and meetings',
    toggle: 'Push notifications',
    why: 'Short alerts about requests and meetings. They never show names or details: you see those only in the app.',
    denied: 'Notifications are turned off for Boston Home in your phone settings.',
    unavailable: 'Push notifications are not available in this version of the app.',
    error: 'Could not change the setting. Please try again.',
    openSettings: 'Open settings',
  },
});
