// Terms of Use. DRAFT: Iryna approves the text and sets `draft: false`. The postal address
// is a PO box, never a home address.
import type { LegalDocument, LegalLanguage } from '../domain/documents';

import { LEGAL_VERSION } from './privacy';

const uk: LegalDocument = {
  title: 'Умови користування',
  updated: LEGAL_VERSION,
  draft: true,
  sections: [
    {
      heading: '1. Про сервіс',
      paragraphs: [
        'Boston Home допомагає жінкам знайти партнерку для спільного життя і побуту («бостонський шлюб»). Сервіс надає фізична особа-підприємець Швець Ірина Василівна, поштова адреса: а/с 6, вул. Данила Щербаківського, 60, м. Київ, 04111, Україна. Контакт: support@boston-home.com. Користуючись застосунком, ви приймаєте ці умови і Політику конфіденційності.',
      ],
    },
    {
      heading: '2. Хто може користуватися',
      paragraphs: [
        'Лише жінки віком від 18 років. Один обліковий запис на людину. Дані про себе мають бути правдивими.',
      ],
    },
    {
      heading: '3. Правила спільноти',
      paragraphs: [
        'Будьте шанобливі. Заборонені погрози, переслідування, образи, шахрайство, фейкові профілі і реклама.',
        'Не публікуйте контакти, адреси чи посилання в оголошеннях і запитах: знайомство починається з відеозустрічі в застосунку.',
        'Не записуйте відеозустрічі і не робіть знімків екрана без згоди іншої учасниці.',
        'Якщо щось не так, завершіть дзвінок, заблокуйте і поскаржтеся. Ми розглядаємо кожну скаргу.',
      ],
    },
    {
      heading: '4. Модерація',
      paragraphs: [
        'Ми можемо приховати оголошення або призупинити обліковий запис, якщо він порушує ці умови чи загрожує безпеці учасниць. Серйозна скарга від людини, з якою ви спілкувалися, може призупинити обліковий запис одразу, до перевірки.',
        'Як ми модеруємо: застосунок автоматично не пропускає контакти й посилання в запитах; модераторка переглядає нові фото, скарги і сигнали можливого спаму чи шахрайства. Рішення приховати оголошення чи призупинити обліковий запис ухвалює людина; єдиний виняток — серйозна скарга, яка призупиняє обліковий запис автоматично до перевірки. Після призупинення ми просимо Apple або Google позначити пристрій, щоб новий обліковий запис з нього теж було призупинено.',
        'Якщо ми приховаємо ваше оголошення чи призупинимо обліковий запис, ми повідомимо вас про це і про причину.',
        'Якщо ви вважаєте, що рішення помилкове, напишіть на support@boston-home.com.',
        'Єдиний контакт для учасниць і органів влади (Акт ЄС про цифрові послуги, DSA, ст. 11 і 12): support@boston-home.com, українською або англійською.',
      ],
    },
    {
      heading: '5. Кредити',
      paragraphs: [
        'Кредити потрібні, щоб надсилати запити, коли це ввімкнено. Вони не мають грошової вартості, їх не можна обміняти чи передати. Якщо запит відхилили, він закінчився або ви його відкликали, кредит повертається.',
        'Покупки в застосунку обробляють App Store і Google Play за їхніми правилами повернення коштів. Право відмовитися від покупки протягом 14 днів і повернення коштів оформлюються через App Store чи Google Play.',
      ],
    },
    {
      heading: '6. Відповідальність',
      paragraphs: [
        'Ми не перевіряємо кожну учасницю особисто і не гарантуємо, що знайомство приведе до спільного життя. Ви самі вирішуєте, з ким зустрічатися і що розповідати. Перед переїздом зустріньтеся в безпечному публічному місці.',
        'Учасниці самі відповідають за те, що пишуть в оголошеннях, запитах і під час дзвінків, і за свої зустрічі поза застосунком. Ми не є стороною домовленостей між учасницями про спільне житло чи витрати.',
        'Ми намагаємося, щоб сервіс працював без перерв, але не гарантуємо цього: можливі технічні роботи і збої в сервісах наших обробників.',
        'Наша відповідальність обмежена в межах, дозволених законом; це не обмежує відповідальність за умисел чи грубу недбалість, за шкоду життю чи здоров’ю, а також ваші права споживачки, яких не можна позбавити договором.',
      ],
    },
    {
      heading: '7. Припинення',
      paragraphs: [
        'Ви можете видалити обліковий запис будь-коли в розділі «Мій профіль».',
        'Якщо ви не відкриваєте застосунок 12 місяців, ми попередимо вас листом. Якщо ви не ввійдете протягом наступних 6 місяців, обліковий запис буде видалено, а невикористані кредити, зокрема куплені, буде втрачено без відшкодування.',
      ],
    },
    {
      heading: '8. Право і зміни',
      paragraphs: [
        'Застосовується право України. Якщо ви споживачка в ЄС, за вами зберігається захист обов’язкових норм вашої країни.',
        'Про суттєві зміни умов ми повідомимо в застосунку заздалегідь.',
      ],
    },
  ],
};

const en: LegalDocument = {
  title: 'Terms of Use',
  updated: LEGAL_VERSION,
  draft: true,
  sections: [
    {
      heading: '1. About the service',
      paragraphs: [
        'Boston Home helps women find a partner to share a life and a home with (a “Boston marriage”). The service is provided by Iryna Vasylivna Shvets, a sole proprietor (FOP) registered in Ukraine, postal address PO Box 6, 60 Danyla Shcherbakivskoho St, Kyiv 04111, Ukraine. Contact: support@boston-home.com. By using the app you accept these terms and the Privacy Policy.',
      ],
    },
    {
      heading: '2. Who can use it',
      paragraphs: ['Women aged 18 and over only. One account per person. What you say about yourself must be true.'],
    },
    {
      heading: '3. Community rules',
      paragraphs: [
        'Be respectful. Threats, stalking, harassment, scams, fake profiles and advertising are not allowed.',
        'Don’t post contact details, addresses or links in listings and requests: getting to know each other starts with a video meeting in the app.',
        'Don’t record video meetings or take screenshots without the other member’s consent.',
        'If something feels wrong, end the call, block and report. We review every report.',
      ],
    },
    {
      heading: '4. Moderation',
      paragraphs: [
        'We may hide a listing or suspend an account that breaks these terms or puts members at risk. A serious report from someone you were in contact with can suspend an account at once, pending review.',
        'How we moderate: the app automatically blocks contact details and links in requests; a moderator reviews new photos, reports and signals of possible spam or fraud. A person decides to hide a listing or suspend an account; the one exception is a serious report, which suspends an account automatically pending review. After a suspension we ask Apple or Google to mark the device, so that a new account from it is suspended too.',
        'If we hide your listing or suspend your account, we tell you, with the reason.',
        'If you think a decision was wrong, write to support@boston-home.com.',
        'Single point of contact for members and authorities (EU Digital Services Act, DSA, art. 11 and 12): support@boston-home.com, in Ukrainian or English.',
      ],
    },
    {
      heading: '5. Credits',
      paragraphs: [
        'Credits are needed to send requests when this is switched on. They have no cash value and cannot be exchanged or transferred. If a request is declined, expires or you withdraw it, the credit is returned.',
        'In-app purchases are handled by the App Store and Google Play under their refund rules. Your 14-day right of withdrawal and refunds are handled through the App Store or Google Play.',
      ],
    },
    {
      heading: '6. Liability',
      paragraphs: [
        'We do not check every member in person and cannot promise that a contact leads to a shared home. You decide whom to meet and what to share. Meet in a safe public place before moving in together.',
        'Members are responsible for what they write in listings, requests and calls, and for their meetings outside the app. We are not a party to any agreement between members about a shared home or costs.',
        'We try to keep the service running without interruption but cannot guarantee it: maintenance and outages at our processors can happen.',
        'Our liability is limited as far as the law allows; this does not limit liability for intent or gross negligence, for harm to life or health, or your consumer rights that cannot be waived by contract.',
      ],
    },
    {
      heading: '7. Ending your account',
      paragraphs: [
        'You can delete your account at any time in My profile.',
        'If you do not open the app for 12 months, we warn you by email. If you do not sign in within the following 6 months, the account is deleted and unused credits, purchased ones included, are lost without refund.',
      ],
    },
    {
      heading: '8. Law and changes',
      paragraphs: [
        'The law of Ukraine applies. If you are a consumer in the EU, you keep the protection of the mandatory rules of your country.',
        'We will tell you in the app in advance about important changes to these terms.',
      ],
    },
  ],
};

export const terms: Record<LegalLanguage, LegalDocument> = { uk, en };
