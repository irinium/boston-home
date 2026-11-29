import { messages } from './messages';

export const inbox = messages({
  uk: {
    title: 'Запити',
    incoming: 'Вхідні',
    outgoing: 'Надіслані',
    accept: 'Прийняти',
    decline: 'Відхилити',
    declineConfirm: 'Відхилити запит? Його не можна буде повернути.',
    empty: 'Запитів поки немає.',
    status: {
      pending: 'Очікує відповіді',
      accepted: 'Прийнято',
      declined: 'Відхилено',
      expired: 'Минув термін',
      withdrawn: 'Скасовано',
    },
  },
  en: {
    title: 'Requests',
    incoming: 'Incoming',
    outgoing: 'Sent',
    accept: 'Accept',
    decline: 'Decline',
    declineConfirm: 'Decline the request? This cannot be undone.',
    empty: 'No requests yet.',
    status: {
      pending: 'Waiting for reply',
      accepted: 'Accepted',
      declined: 'Declined',
      expired: 'Expired',
      withdrawn: 'Withdrawn',
    },
  },
});
