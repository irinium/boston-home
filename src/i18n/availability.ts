import { messages } from './messages';

export const availability = messages({
  uk: {
    title: 'Мій вільний час',
    intro: 'Позначте, коли вам зручно поговорити на відео. Цей час бачать лише ті, чий запит ви прийняли.',
    day: 'День',
    from: 'Початок',
    length: 'Тривалість',
    hours: '{{count}} год',
    add: 'Додати',
    empty: 'Поки що немає вільного часу.',
    remove: 'Прибрати',
    open: 'Мій вільний час',
    overlaps: 'Цей час перетинається з уже доданим.',
    removeConfirm: 'Прибрати цей вільний час?',
  },
  en: {
    title: 'My free time',
    intro: 'Mark when you are free for a video call. Only people whose request you accepted can see it.',
    day: 'Day',
    from: 'Start',
    length: 'Length',
    hours: '{{count}} h',
    add: 'Add',
    empty: 'No free time yet.',
    remove: 'Remove',
    open: 'My free time',
    overlaps: 'This overlaps time you already added.',
    removeConfirm: 'Remove this free time?',
  },
});
