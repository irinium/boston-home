import { messages } from './messages';

export const hideCountries = messages({
  uk: {
    title: 'Приховати в країнах',
    open: 'Приховати оголошення в країнах',
    intro: 'Ваше оголошення не бачитимуть шукачки, які перебувають у вибраних країнах.',
    howItWorks:
      'Ми визначаємо країну шукачки за її мережею. Якщо країну не вдається визначити (наприклад, Tor), оголошення теж приховане. Воно приховане й від усіх, чиє власне оголошення в одній із цих країн. Хто користується VPN, може це обійти, тож налаштування ускладнює пошук вашого оголошення з цих країн, але не робить його неможливим.',
    addMine: 'Додати мою країну ({{country}})',
    field: 'Додати країну',
    hiddenIn: 'Приховано в (натисніть, щоб прибрати):',
    none: 'Оголошення видно в усіх країнах.',
    saved: 'Збережено.',
    noListing: 'Спершу створіть оголошення.',
  },
  en: {
    title: 'Hide in countries',
    open: 'Hide my listing in countries',
    intro: 'Searchers located in the countries you choose will not see your listing.',
    howItWorks:
      'We tell where a searcher is from her network. When we cannot tell (for example Tor), the listing is hidden too, and it is also hidden from anyone whose own listing is in one of these countries. Someone using a VPN can get around this, so the setting makes your listing harder to find from these countries, not impossible.',
    addMine: 'Add my country ({{country}})',
    field: 'Add a country',
    hiddenIn: 'Hidden in (tap to remove):',
    none: 'Your listing is visible in every country.',
    saved: 'Saved.',
    noListing: 'Create your listing first.',
  },
});
