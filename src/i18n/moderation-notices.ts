import { messages } from './messages';

export const moderationNotices = messages({
  uk: {
    restriction: {
      account_suspended: 'Ваш акаунт призупинено',
      listing_hidden: 'Ваше оголошення приховано',
    },
    scope: {
      account_suspended: 'Поки діє рішення, ваше оголошення приховане, а запити й зустрічі недоступні.',
      listing_hidden: 'Його не показують у пошуку й на карті. Решта акаунта працює як раніше.',
    },
    decided: 'Рішення від {{date}}',
    lifted: 'Скасовано {{date}}',
    ground: 'Підстава: {{rule}}',
    grounds: {
      not_a_woman: 'сервіс лише для жінок (правила спільноти)',
      threats: 'погрози (правила спільноти: без образ і погроз)',
      harassment: 'образи чи переслідування (правила спільноти)',
      stalking: 'стеження за іншою учасницею',
      fake_profile: 'неправдивий профіль',
      inappropriate_content: 'неприйнятний вміст',
      underage: 'сервіс лише для повнолітніх, 18+ (правила спільноти)',
      scam: 'шахрайство',
      commerce: 'комерція чи реклама (правила спільноти)',
      child_photos: 'фото облич дітей (правила спільноти)',
      banned_device: 'вхід із пристрою, який раніше заблокували за порушення',
      other: 'порушення Умов користування',
    },
    facts: 'Що ми встановили: {{statement}}',
    automated: 'Рішення ухвалено автоматично. Модераторка перевіряє такі рішення, і ви можете попросити перевірку.',
    manual: 'Рішення ухвалила модераторка.',
    reviewed: 'Модераторка перевірила це рішення {{date}}.',
    appeal:
      'Не згодні? Напишіть на {{email}} протягом шести місяців: рішення перегляне людина, і ми відповімо. Ви також можете звернутися до сертифікованого органу позасудового врегулювання спорів або до суду.',
    appealNoEmail:
      'Не згодні? Напишіть нам через «Підтримку» протягом шести місяців: рішення перегляне людина, і ми відповімо. Ви також можете звернутися до сертифікованого органу позасудового врегулювання спорів або до суду.',
  },
  en: {
    restriction: {
      account_suspended: 'Your account is suspended',
      listing_hidden: 'Your listing is hidden',
    },
    scope: {
      account_suspended: 'While the decision is in force, your listing is hidden and requests and meetings are unavailable.',
      listing_hidden: 'It is not shown in search or on the map. The rest of your account works as before.',
    },
    decided: 'Decided on {{date}}',
    lifted: 'Lifted on {{date}}',
    ground: 'Ground: {{rule}}',
    grounds: {
      not_a_woman: 'the service is for women only (community rules)',
      threats: 'threats (community rules: no insults or threats)',
      harassment: 'insults or harassment (community rules)',
      stalking: 'stalking another member',
      fake_profile: 'a false profile',
      inappropriate_content: 'inappropriate content',
      underage: 'the service is for adults only, 18+ (community rules)',
      scam: 'fraud',
      commerce: 'commerce or advertising (community rules)',
      child_photos: "photos of children's faces (community rules)",
      banned_device: 'signing in from a device that was banned earlier for a violation',
      other: 'a breach of the Terms of Use',
    },
    facts: 'What we found: {{statement}}',
    automated: 'This decision was made automatically. A moderator reviews such decisions, and you can ask for a review.',
    manual: 'A moderator made this decision.',
    reviewed: 'A moderator reviewed this decision on {{date}}.',
    appeal:
      'Disagree? Write to {{email}} within six months: a person reviews the decision and we answer. You can also go to a certified out-of-court dispute settlement body or to a court.',
    appealNoEmail:
      'Disagree? Write to us through Support within six months: a person reviews the decision and we answer. You can also go to a certified out-of-court dispute settlement body or to a court.',
  },
});
