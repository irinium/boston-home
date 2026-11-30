import { messages } from './messages';

export const bestMatch = messages({
  uk: {
    sort: 'Найкращий збіг',
    sortHint: 'Спершу оголошення, умови яких найкраще пасують до вашого оголошення.',
    percent: 'Збіг {{percent}}%',
    savedSets: 'Збережені фільтри',
    saveCurrent: 'Зберегти поточні фільтри',
    filterCount: 'Активних фільтрів: {{count}}',
    name: 'Назва, напр. Київ з дітьми',
    full: 'Можна зберегти до 10 наборів фільтрів. Видаліть один, щоб зберегти новий.',
    none: 'Збережених фільтрів ще немає.',
    open: 'Відкрити',
    outdated: 'Цей набір збережено іншою версією застосунку, його вже не можна відкрити.',
    delete: 'Видалити',
  },
  en: {
    sort: 'Best match',
    sortHint: 'Listings whose conditions fit your own listing best come first.',
    percent: 'Match {{percent}}%',
    savedSets: 'Saved filters',
    saveCurrent: 'Save the current filters',
    filterCount: 'Active filters: {{count}}',
    name: 'Name, e.g. Kyiv with kids',
    full: 'You can keep up to 10 saved filter sets. Delete one to save a new one.',
    none: 'No saved filters yet.',
    open: 'Open',
    outdated: 'This set was saved by another version of the app and can no longer be opened.',
    delete: 'Delete',
  },
});
