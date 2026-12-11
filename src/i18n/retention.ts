import { messages } from './messages';

export const retention = messages({
  uk: {
    keptTitle: 'З поверненням',
    kept: 'Ваш обліковий запис понад рік був неактивним і мав бути видалений {{date}} разом з невикористаними кредитами, зокрема купленими. Ви повернулися, тож ми його залишаємо. Після 12 місяців без активності ми надсилаємо лист-попередження, а через 6 місяців обліковий запис видаляється.',
    keptFree:
      'Ваш обліковий запис понад рік був неактивним і мав бути видалений {{date}}. Ви повернулися, тож ми його залишаємо. Після 12 місяців без активності ми надсилаємо лист-попередження, а через 6 місяців обліковий запис видаляється.',
  },
  en: {
    keptTitle: 'Welcome back',
    kept: 'Your account had no activity for over a year and was due to be deleted on {{date}}, together with any unused credits, purchased ones included. Because you are back, it is kept. After 12 months without activity we send a warning email, and the account is deleted 6 months later.',
    keptFree:
      'Your account had no activity for over a year and was due to be deleted on {{date}}. Because you are back, it is kept. After 12 months without activity we send a warning email, and the account is deleted 6 months later.',
  },
});
