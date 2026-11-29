import { messages } from './messages';

export const safety = messages({
  uk: {
    title: 'Безпека',
    open: 'Поради з безпеки',
    intro: 'Більшість жінок тут шукають того ж, що й ви. Ці звички бережуть вас від тих небагатьох, хто ні.',
    tips: {
      publicPlace: { title: 'Перша зустріч у публічному місці', body: 'Після відеодзвінка зустріньтеся вдень у кав’ярні чи парку. Добирайтеся туди й назад самостійно.' },
      noMoney: { title: 'Ніколи не надсилайте грошей', body: 'Жодних позик, завдатків, квитків чи «термінових ситуацій». Хто просить гроші, той шахрайка: поскаржтеся.' },
      noAddress: { title: 'Не розкривайте адресу', body: 'Не діліться адресою, документами, місцем роботи чи номерами авто, доки справді їй не довіряєте.' },
      tellFriend: { title: 'Розкажіть близькій людині', body: 'Повідомте подрузі, коли і де ви зустрічаєтеся, і напишіть їй після зустрічі.' },
      trustYourself: { title: 'Довіряйте відчуттям', body: 'Якщо щось не так, ви можете будь-коли завершити дзвінок чи піти. Ви нікому не винні пояснень.' },
      reportBlock: { title: 'Блокуйте і скаржтеся', body: 'Заблокуйте ту, з ким вам некомфортно, і поскаржтеся. Ми розглядаємо кожну скаргу.' },
    },
    checklist: {
      title: 'Перед першим дзвінком з нею',
      intro: 'Коротка перевірка перед першою зустріччю з цією людиною.',
      items: {
        noMoney: 'Я не надсилатиму грошей і банківських даних',
        noAddress: 'Я не показуватиму адресу, документи чи номери авто',
        publicPlace: 'Якщо зустрінемося наживо, вперше це буде публічне місце',
        toldSomeone: 'Близька людина знає про цей дзвінок',
      },
      continue: 'Перейти до дзвінка',
    },
  },
  en: {
    title: 'Safety',
    open: 'Safety tips',
    intro: 'Most women here look for the same thing you do. These habits keep you safe with the few who do not.',
    tips: {
      publicPlace: { title: 'Meet in a public place first', body: 'After the video call, meet in a café or park in daylight. Get there and back on your own.' },
      noMoney: { title: 'Never send money', body: 'No loans, deposits, tickets or “emergencies”. Anyone who asks for money is a scam: report her.' },
      noAddress: { title: 'Keep your address private', body: 'Don’t share your address, documents, workplace or car plates until you really trust her.' },
      tellFriend: { title: 'Tell someone you trust', body: 'Let a friend know when and where you meet, and check in with her afterwards.' },
      trustYourself: { title: 'Trust your feelings', body: 'If something feels wrong, you can end the call or leave at any moment. You owe nobody an explanation.' },
      reportBlock: { title: 'Block and report', body: 'Block anyone who makes you uncomfortable and report her. We review every report.' },
    },
    checklist: {
      title: 'Before your first call with her',
      intro: 'A short check before you meet her for the first time.',
      items: {
        noMoney: 'I will not send money or share bank details',
        noAddress: 'I will not show my address, documents or car plates',
        publicPlace: 'If we meet in person, the first time is in a public place',
        toldSomeone: 'Someone I trust knows about this call',
      },
      continue: 'Continue to the call',
    },
  },
});
