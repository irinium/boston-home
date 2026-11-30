import { messages } from './messages';

export const afterMeeting = messages({
  uk: {
    title: 'Усе гаразд?',
    body: 'У вас була відеозустріч {{date}}. Якщо щось було не так, поскаржтеся або заблокуйте її. Вона про це не дізнається.',
    ok: 'Усе добре',
    report: 'Поскаржитися',
    block: 'Заблокувати',
    blockConfirm: 'Заблокувати її? Вона більше не бачитиме вас і не зможе з вами звʼязатися.',
    badge: 'Зустрілася на відео',
    badgeHint: 'Вона вже зустрічалася з іншою жінкою на відеодзвінку.',
    filter: 'Лише жінки, які вже зустрічалися на відео',
  },
  en: {
    title: 'Is everything OK?',
    body: 'You had a video meeting on {{date}}. If something felt wrong, report it or block her. She is not told.',
    ok: 'Everything is fine',
    report: 'Report',
    block: 'Block',
    blockConfirm: 'Block her? She will no longer see you or contact you.',
    badge: 'Met in video',
    badgeHint: 'She has already met another woman in a video call.',
    filter: 'Only women who have met someone in video',
  },
});
