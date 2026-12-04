// Privacy Policy (GDPR, Swiss FADP). DRAFT: Iryna approves the text and sets `draft: false`. The
// postal address is a PO box, never a home address. The contact is the privacy@ mailbox.
// Release check (T49): the DPA sentence in section 5 may stay only once those DPAs are signed.
import type { LegalDocument, LegalLanguage } from '../domain/documents';

export const LEGAL_VERSION = '2026-11-29';

const uk: LegalDocument = {
  title: 'Політика конфіденційності',
  updated: LEGAL_VERSION,
  draft: true,
  sections: [
    {
      heading: '1. Хто відповідає за ваші дані',
      paragraphs: [
        'Контролер даних: фізична особа-підприємець Швець Ірина Василівна, поштова адреса: а/с 6, вул. Данила Щербаківського, 60, м. Київ, 04111, Україна. Контакт з питань приватності: privacy@boston-home.com.',
        'Якщо контролер зміниться, наприклад сервіс перейде до компанії, ми оновимо цю політику і заздалегідь повідомимо вас про це в застосунку.',
        'Ця політика пояснює, які дані збирає застосунок Boston Home, навіщо, де вони зберігаються і які у вас права за Загальним регламентом ЄС про захист даних (GDPR), Законом України «Про захист персональних даних» та швейцарським Законом про захист даних (FADP).',
        'Дані облікового запису (ідентифікатор і email) потрібні, щоб укласти і виконати договір: без них сервісом користуватися неможливо.',
      ],
    },
    {
      heading: '2. Які дані ми збираємо',
      paragraphs: [
        'Обліковий запис: ідентифікатор і email-адреса, залежно від способу входу. Через Sign in with Apple ми не просимо ні імені, ні email, тож отримуємо лише ідентифікатор від Apple. Google дає лише вашу email-адресу (інших даних ми не просимо). Під час входу кодом ми отримуємо адресу, на яку надсилаємо одноразовий код. Ми не просимо номер телефону чи документи.',
        'Профіль: ім’я, яке ви показуєте, вікова група, мови, фото профілю, статус перевірки.',
        'Оголошення: те, що ви пишете про себе і про бажане спільне життя, умови (діти, тварини, звички, побут), країна і місто. Координати зберігаються лише приблизно (з точністю близько 5 км і зі зсувом), точна адреса не зберігається ніколи.',
        'Взаємодія: запити і їхні статуси, ваш вільний час, заплановані відеозустрічі, скарги, які ви подали, блокування, історія кредитів.',
        'Перевірка пристрою: після входу застосунок перевіряє, що він справжній і працює на справжньому пристрої (Apple App Attest і DeviceCheck, Google Play Integrity). Ми зберігаємо результат і час перевірки, а на iPhone ще й відкритий ключ застосунку. Ідентифікатор пристрою ми не зберігаємо.',
        'Безпека: відбиток кожного фото (перцептивний хеш), щоб помітити те саме фото у двох облікових записах. Сигнали можливого спаму чи шахрайства: багато запитів за короткий час, повторні спроби передати контакти чи посилання в запиті (ми зберігаємо час кожної спроби, а коли спрацьовує сигнал, ще й текст останньої заблокованої спроби, щоб модераторка могла його переглянути; він видаляється разом з обліковим записом), кілька скарг. Також зв’язки між обліковими записами з тим самим фото, текстом оголошення чи пристроєм.',
        'Ми збираємо лише те, що потрібно для роботи сервісу. Ми не показуємо ваші контакти чи точне місце іншим учасницям до відеозустрічі.',
      ],
    },
    {
      heading: '3. Навіщо і на якій підставі',
      paragraphs: [
        'Щоб надавати сервіс: показувати оголошення, передавати запити і організовувати відеозустрічі (виконання договору, ст. 6(1)(b) GDPR).',
        'Щоб захищати учасниць: перевірка, перегляд нових фото модераторкою, модерація скарг, блокування і призупинення облікових записів, а також виявлення ботів, спаму, шахрайства і повторних облікових записів через перевірку пристрою, відбитки фото і сигнали (законний інтерес у безпеці спільноти, ст. 6(1)(f) GDPR).',
        'Сигнали і зв’язки лише показують обліковий запис модераторці. Рішення завжди ухвалює людина, автоматично ніхто не блокується за ними. Якщо модераторка призупиняє обліковий запис, ми просимо Apple чи Google позначити пристрій (один біт), щоб новий обліковий запис з нього теж призупинявся. Ця позначка не пов’язана з вашим ім’ям, і через 12 місяців ми її більше не враховуємо.',
        'Дані в оголошенні можуть розкривати чутливу інформацію, наприклад про ваше особисте життя, здоров’я чи переконання. Ми обробляємо їх лише за вашою явною згодою (ст. 9(2)(a) GDPR): перед публікацією ви окремо ставите галочку, і ми зберігаємо версію цієї політики та час згоди.',
        'Ви можете відкликати згоду будь-коли в розділі «Мій профіль». Тоді ваше оголошення ставиться на паузу і більше не показується; обробка до відкликання лишається законною.',
      ],
    },
    {
      heading: '4. Відеозустрічі',
      paragraphs: [
        'Відеозустрічі проходять через Daily.co в приватних кімнатах з персональними посиланнями, що діють недовго.',
        'Ми нічого не записуємо: ні відео, ні звук, ні чат. Daily не зберігає вміст дзвінків. Ми зберігаємо лише час зустрічі та її статус.',
      ],
    },
    {
      heading: '5. Обробники та інші одержувачі',
      paragraphs: [
        'Supabase (база даних, вхід, сховище фото): дані зберігаються в ЄС, у регіоні Франкфурт (Німеччина).',
        'Daily.co (відеозв’язок): обробляє дані дзвінка лише під час зустрічі. Daily — компанія зі США; передача захищена стандартними договірними положеннями ЄС.',
        'Apple (Sign in with Apple): підтверджує вашу особу під час входу.',
        'Google (Google Maps в iOS і Android): показує карту з приблизними точками оголошень. Google отримує лише ділянку карти, яку ви переглядаєте, а не ваші дані з профілю.',
        'Google (вхід через Google): підтверджує вашу особу під час входу і передає нам лише вашу email-адресу. Ми не отримуємо ваш пароль Google, імені чи контактів не запитуємо.',
        'Expo (push-сповіщення): доставляє сповіщення на ваш пристрій. Сповіщення не містять імен чи текстів оголошень.',
        'Cloudflare Turnstile (захист від ботів): перед надсиланням коду на email перевіряє, що вхід робить людина. Cloudflare отримує вашу IP-адресу та технічні дані браузера й пристрою, але не вашу email-адресу і не дані профілю, і не використовує їх для реклами. Cloudflare — компанія зі США; передача захищена стандартними договірними положеннями ЄС у договорі про обробку даних (DPA) Cloudflare.',
        'Resend (листи): надсилає службові листи, наприклад про реєстрацію, запити, покупки та попередження про видалення облікового запису. Листи обробляються в регіоні ЄС.',
        'Sentry (звіти про збої): отримує технічні дані про збій застосунку чи сервера: тип помилки, місце в коді, версію застосунку, модель пристрою та систему. Без імені, пошти, IP-адреси та ідентифікатора облікового запису. Дані зберігаються в ЄС, у Німеччині, до 90 днів. Sentry — компанія зі США; з нею укладено договір про обробку даних (DPA) зі стандартними договірними положеннями ЄС.',
        'Apple App Store і Google Play (покупки в застосунку): обробляють оплату за власними правилами. Ми отримуємо лише підтвердження покупки, а не дані вашої картки.',
        'Apple (App Attest, DeviceCheck) і Google (Play Integrity): підтверджують, що застосунок і пристрій справжні, і зберігають позначку пристрою після призупинення облікового запису модераторкою.',
        'Supabase, Daily, Expo, Cloudflare, Resend і Sentry обробляють дані від нашого імені за договором про обробку даних (DPA). Якщо дані обробляються за межами ЄС і Швейцарії, передачу захищають стандартні договірні положення ЄС. Apple і Google (вхід, покупки, карта, перевірка пристрою) діють за власними умовами як самостійні контролери.',
        'Ми не продаємо ваші дані і не передаємо їх рекламним мережам.',
      ],
    },
    {
      heading: '6. Скільки ми зберігаємо',
      paragraphs: [
        'Поки існує ваш обліковий запис. Запити без відповіді закінчуються автоматично. Через 30 днів після завершення запиту текст повідомлення в ньому видаляється; лишається тільки запис про те, що ви контактували, бо він потрібен для безпеки (блокування і скарги).',
        'Якщо ви не відкриваєте застосунок 12 місяців, ми надсилаємо лист-попередження і починається пільговий період 6 місяців. Якщо за цей час ви увійдете, обліковий запис збережеться. Інакше його буде видалено разом з невикористаними кредитами. Облікові записи, щодо яких триває розгляд скарги або які призупинено, не видаляються, поки розгляд не завершено.',
        'Записи про покупки ми зберігаємо в псевдонімізованому вигляді стільки, скільки вимагає бухгалтерський облік (юридичний обов’язок, ст. 6(1)(c) GDPR).',
        'Після видалення облікового запису профіль, оголошення, фото, запити, зустрічі, кредити, перевірки пристрою, відбитки фото, сигнали та зв’язки між обліковими записами видаляються одразу. Скарги на інших учасниць зберігаються для модерації без зв’язку з вашим обліковим записом. Позначка пристрою після призупинення зберігається в Apple чи Google, а не в нас, і ми не враховуємо її довше ніж 12 місяців.',
      ],
    },
    {
      heading: '7. Ваші права',
      paragraphs: [
        'Ви можете отримати копію своїх даних, зокрема щоб перенести їх до іншого сервісу (право на перенесення даних): «Мій профіль» → «Експортувати мої дані». Ви отримаєте файл JSON; посилання на фото в ньому діють одну годину.',
        'Ви можете виправити дані у профілі й оголошенні, а також видалити обліковий запис: «Мій профіль» → «Видалити обліковий запис».',
        'Ви маєте право заперечити проти обробки або обмежити її, написавши на privacy@boston-home.com. Ми відповідаємо протягом місяця.',
        'Ви можете подати скаргу до наглядового органу: в Україні — Уповноважений Верховної Ради України з прав людини, у Швейцарії — Федеральний уповноважений із захисту даних та інформації (FDPIC), в ЄС — орган вашої країни.',
      ],
    },
    {
      heading: '8. Вік і безпека',
      paragraphs: [
        'Сервіс лише для повнолітніх (від 18 років). Не діліться документами, адресою чи номерами авто в оголошеннях і під час дзвінків.',
      ],
    },
    {
      heading: '9. Зміни',
      paragraphs: ['Якщо ми змінимо цю політику, ми оновимо дату вгорі і повідомимо вас у застосунку про суттєві зміни.'],
    },
  ],
};

const en: LegalDocument = {
  title: 'Privacy Policy',
  updated: LEGAL_VERSION,
  draft: true,
  sections: [
    {
      heading: '1. Who is responsible for your data',
      paragraphs: [
        'Controller: Iryna Vasylivna Shvets, a sole proprietor (FOP) registered in Ukraine, postal address PO Box 6, 60 Danyla Shcherbakivskoho St, Kyiv 04111, Ukraine. Privacy contact: privacy@boston-home.com.',
        'If the controller changes, for example when a company takes over the service, we will update this policy and tell you in the app in advance.',
        'This policy explains what data the Boston Home app collects, why, where it is stored, and your rights under the EU General Data Protection Regulation (GDPR), the Law of Ukraine on Personal Data Protection and the Swiss Federal Act on Data Protection (FADP).',
        'Account data (the identifier and email) is needed to enter into and perform our contract with you: without it you cannot use the service.',
      ],
    },
    {
      heading: '2. What we collect',
      paragraphs: [
        'Account: an identifier and an email address, depending on how you sign in. With Sign in with Apple we ask for neither your name nor your email, so we get only an identifier from Apple. Google gives only your email address (we ask for nothing else). With a one-time code we get the address we send the code to. We never ask for a phone number or documents.',
        'Profile: the name you show, age band, languages, profile photo and verification status.',
        'Listing: what you write about yourself and the shared life you are looking for, your conditions (children, pets, habits, household), country and city. Coordinates are stored only approximately (about 5 km, with an offset); your exact address is never stored.',
        'Activity: requests and their status, your free time, booked video meetings, reports you filed, blocks and your credit history.',
        'Device check: after sign-in the app checks that it is genuine and runs on a real device (Apple App Attest and DeviceCheck, Google Play Integrity). We store the result and the time of the check, and on iPhone the app’s public key. We store no device identifier.',
        'Safety: a fingerprint of each photo (perceptual hash), to notice the same photo on two accounts. Signals of possible spam or fraud: many requests in a short time, repeated attempts to pass contact details or links in a request (we store the time of each attempt, and when a signal is raised also the text of the latest blocked attempt, so a moderator can review it; it is deleted with your account), and several reports. Also links between accounts that share a photo, listing text or device.',
        'We collect only what the service needs. Your contact details and exact location are never shown to other members before a video meeting.',
      ],
    },
    {
      heading: '3. Why, and on what legal basis',
      paragraphs: [
        'To provide the service: showing listings, passing on requests and arranging video meetings (performance of a contract, GDPR art. 6(1)(b)).',
        'To keep members safe: verification, a moderator’s review of new photos, handling reports, blocking and suspending accounts, and detecting bots, spam, fraud and repeat accounts through device checks, photo fingerprints and signals (legitimate interest in the safety of the community, GDPR art. 6(1)(f)).',
        'Signals and links only show an account to a moderator. A person always decides; nobody is suspended automatically because of them. If a moderator suspends an account, we ask Apple or Google to mark the device (one bit), so that a new account from it is suspended too. The mark is not linked to your name, and after 12 months we no longer take it into account.',
        'Your listing may reveal sensitive information, for example about your private life, health or beliefs. We process it only with your explicit consent (GDPR art. 9(2)(a)): before publishing you tick a separate box, and we store the version of this policy and the time of your consent.',
        'You can withdraw your consent at any time in My profile. Your listing is then paused and no longer shown; processing before the withdrawal stays lawful.',
      ],
    },
    {
      heading: '4. Video meetings',
      paragraphs: [
        'Video meetings run on Daily.co in private rooms with personal, short-lived links.',
        'Nothing is recorded: no video, no audio, no chat. Daily does not store call content. We only keep the meeting time and its status.',
      ],
    },
    {
      heading: '5. Processors and other recipients',
      paragraphs: [
        'Supabase (database, sign-in, photo storage): data is stored in the EU, in the Frankfurt region (Germany).',
        'Daily.co (video calls): processes call data only during a meeting. Daily is a US company; the transfer is covered by the EU Standard Contractual Clauses.',
        'Apple (Sign in with Apple): confirms your identity when you sign in.',
        'Google (Google Maps on iOS and Android): shows the map with approximate listing points. Google receives only the map area you look at, not your profile data.',
        'Google (Sign in with Google): confirms your identity when you sign in and passes us only your email address. We never receive your Google password and do not ask for your name or contacts.',
        'Expo (push notifications): delivers notifications to your device. Notifications contain no names or listing texts.',
        'Cloudflare Turnstile (bot protection): before a code is sent by email, checks that a person is signing in. Cloudflare receives your IP address and technical browser and device data, but not your email address or profile data, and does not use them for advertising. Cloudflare is a US company; the transfer is covered by the EU Standard Contractual Clauses in Cloudflare’s data processing agreement (DPA).',
        'Resend (emails): sends service emails, for example about sign-up, requests, purchases and the warning before an account is deleted. Emails are processed in the EU region.',
        'Sentry (crash reports): receives technical details about an app or server failure: the error type, where in the code it happened, the app version, the device model and the operating system. No name, email, IP address or account id. Data is stored in the EU, in Germany, for up to 90 days. Sentry is a US company; a data processing agreement (DPA) with the EU Standard Contractual Clauses is in place.',
        'Apple App Store and Google Play (in-app purchases): handle the payment under their own terms. We receive only the purchase receipt, never your card details.',
        'Apple (App Attest, DeviceCheck) and Google (Play Integrity): confirm that the app and the device are genuine, and keep the device mark after a moderator suspends an account.',
        'Supabase, Daily, Expo, Cloudflare, Resend and Sentry process data on our behalf under a data processing agreement (DPA). Where data is processed outside the EU and Switzerland, the transfer is covered by the EU Standard Contractual Clauses. Apple and Google (sign-in, purchases, the map, device checks) act under their own terms as independent controllers.',
        'We do not sell your data or share it with advertising networks.',
      ],
    },
    {
      heading: '6. How long we keep it',
      paragraphs: [
        'For as long as your account exists. Unanswered requests expire automatically. 30 days after a request ended, its message is deleted; only the record that you were in contact stays, because safety needs it (blocking and reports).',
        'If you do not open the app for 12 months, we send you a warning email and a 6-month grace period starts. If you sign in during it, your account is kept. Otherwise it is deleted together with any unused credits. Accounts under an open report or suspended are not deleted until the review is finished.',
        'Purchase records are kept pseudonymised for as long as accounting law requires (legal obligation, GDPR art. 6(1)(c)).',
        'When you delete your account, your profile, listing, photos, requests, meetings, credits, device checks, photo fingerprints, signals and account links are deleted at once. Reports about other members are kept for moderation, no longer linked to your account. A device mark after a suspension is kept by Apple or Google, not by us, and we take it into account for 12 months at most.',
      ],
    },
    {
      heading: '7. Your rights',
      paragraphs: [
        'You can get a copy of your data, also to move it to another service (data portability): My profile → Export my data. You receive a JSON file; the photo links in it work for one hour.',
        'You can correct your data in your profile and listing, and delete your account: My profile → Delete account.',
        'You can object to or restrict processing by writing to privacy@boston-home.com. We answer within one month.',
        'You can complain to a supervisory authority: in Ukraine the Ukrainian Parliament Commissioner for Human Rights, in Switzerland the Federal Data Protection and Information Commissioner (FDPIC), in the EU the authority of your country.',
      ],
    },
    {
      heading: '8. Age and safety',
      paragraphs: [
        'The service is for adults (18 and over) only. Don’t share documents, your address or car plates in listings or during calls.',
      ],
    },
    {
      heading: '9. Changes',
      paragraphs: ['If we change this policy, we update the date above and tell you in the app about important changes.'],
    },
  ],
};

export const privacy: Record<LegalLanguage, LegalDocument> = { uk, en };
