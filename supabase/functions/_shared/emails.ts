// Transactional emails: neutral texts and the send use case, behind ports so it runs the same in
// Deno and in Jest. Texts never name the app's purpose, another person or any message content,
// because an inbox (or a shared screen) is not private.

export type EmailKind =
  | 'welcome'
  | 'request_received'
  | 'credits_purchased'
  | 'deletion_warning'
  | 'account_deleted'
  | 'account_suspended'
  | 'listing_paused';

export type EmailLocale = 'uk' | 'en';

/** A row from public.claim_email_batch. */
export type QueuedEmail = {
  id: number;
  kind: EmailKind;
  to_email: string;
  locale: string;
  data: Record<string, unknown>;
  unsubscribe_token: string | null;
};

export type OutgoingEmail = { to: string; subject: string; text: string; headers?: Record<string, string> };

export type EmailPorts = {
  claim: (limit: number) => Promise<QueuedEmail[]>;
  finish: (sent: number[], retry: number[]) => Promise<void>;
  send: (email: OutgoingEmail) => Promise<void>;
  /** The one-click unsubscribe URL for a token. */
  unsubscribeUrl: (token: string) => string;
  log: (message: string, detail?: unknown) => void;
};

export const FINISH_ATTEMPTS = 3;

type Text = { subject: string; body: string[] };

const date = (value: unknown, locale: EmailLocale) => {
  const d = new Date(String(value ?? ''));
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString(locale === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};

const count = (value: unknown) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
};

const TEXTS: Record<EmailLocale, Record<EmailKind, (data: Record<string, unknown>) => Text>> = {
  uk: {
    welcome: () => ({
      subject: 'Ваш акаунт створено',
      body: ['Вітаємо! Ваш акаунт готовий, далі все відбувається в застосунку.', 'Якщо ви його не створювали, просто проігноруйте цей лист.'],
    }),
    request_received: () => ({ subject: 'У вас новий запит', body: ['Відкрийте застосунок, щоб його переглянути.'] }),
    credits_purchased: (d) => ({
      subject: 'Покупку підтверджено',
      body: [`Кредитів додано: ${count(d.credits)}.`, d.at ? `Дата: ${date(d.at, 'uk')}.` : '', 'Вони вже на вашому рахунку в застосунку.'],
    }),
    deletion_warning: (d) => ({
      subject: 'Ваш акаунт буде видалено',
      body: [
        'Ви давно не користувалися акаунтом.',
        d.delete_after ? `Його буде видалено ${date(d.delete_after, 'uk')}.` : 'Його буде видалено через шість місяців.',
        'Щоб зберегти акаунт, просто увійдіть у застосунок до цієї дати.',
      ],
    }),
    account_deleted: () => ({
      subject: 'Ваш акаунт видалено',
      body: ['Ваш акаунт і пов’язані з ним дані видалено.', 'Якщо це зробили не ви, відповідайте на цей лист.'],
    }),
    account_suspended: () => ({
      subject: 'Ваш акаунт тимчасово призупинено',
      body: [
        'Акаунт призупинено на час перевірки. Поки вона триває, анкета прихована, а запити й зустрічі недоступні.',
        'Причину рішення і як його оскаржити ви знайдете в застосунку: «Мій профіль».',
        'Якщо вважаєте це помилкою, відповідайте на цей лист.',
      ],
    }),
    listing_paused: (d) => ({
      subject: 'Вашу анкету призупинено',
      body: d.hidden === true
        ? ['Вашу анкету більше не показують у пошуку.', 'Причину рішення і як його оскаржити ви знайдете в застосунку: «Мій профіль».']
        : ['Вашу анкету більше не показують у пошуку.', 'Подробиці — у застосунку.'],
    }),
  },
  en: {
    welcome: () => ({
      subject: 'Your account is ready',
      body: ['Welcome! Your account is ready; everything else happens in the app.', 'If you did not create it, just ignore this email.'],
    }),
    request_received: () => ({ subject: 'You have a new request', body: ['Open the app to see it.'] }),
    credits_purchased: (d) => ({
      subject: 'Purchase confirmed',
      body: [`Credits added: ${count(d.credits)}.`, d.at ? `Date: ${date(d.at, 'en')}.` : '', 'They are already in your account in the app.'],
    }),
    deletion_warning: (d) => ({
      subject: 'Your account will be deleted',
      body: [
        'You have not used your account for a long time.',
        d.delete_after ? `It will be deleted on ${date(d.delete_after, 'en')}.` : 'It will be deleted in six months.',
        'To keep it, just sign in to the app before then.',
      ],
    }),
    account_deleted: () => ({
      subject: 'Your account is deleted',
      body: ['Your account and its data have been deleted.', 'If this was not you, reply to this email.'],
    }),
    account_suspended: () => ({
      subject: 'Your account is suspended for now',
      body: [
        'Your account is suspended while we review it. Meanwhile your listing is hidden and requests and meetings are unavailable.',
        'The reason for the decision and how to contest it are in the app, under My profile.',
        'If you think this is a mistake, reply to this email.',
      ],
    }),
    listing_paused: (d) => ({
      subject: 'Your listing is paused',
      body: d.hidden === true
        ? ['Your listing is no longer shown in search.', 'The reason for the decision and how to contest it are in the app, under My profile.']
        : ['Your listing is no longer shown in search.', 'See the app for details.'],
    }),
  },
};

const FOOTER: Record<EmailLocale, (url: string) => string> = {
  uk: (url) => `Не хочете отримувати листи про нові запити? Відпишіться: ${url}`,
  en: (url) => `Don't want emails about new requests? Unsubscribe: ${url}`,
};

export const emailLocale = (value: string): EmailLocale => (value === 'en' ? 'en' : 'uk');

/** Renders a queued email. Optional emails get a footer link and one-click List-Unsubscribe headers. */
export function renderEmail(row: QueuedEmail, unsubscribeUrl: (token: string) => string): OutgoingEmail {
  const locale = emailLocale(row.locale);
  const { subject, body } = TEXTS[locale][row.kind](row.data ?? {});
  const lines = body.filter(Boolean);
  if (!row.unsubscribe_token) return { to: row.to_email, subject, text: lines.join('\n\n') };
  const url = unsubscribeUrl(row.unsubscribe_token);
  return {
    to: row.to_email,
    subject,
    text: [...lines, '—', FOOTER[locale](url)].join('\n\n'),
    headers: { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

/** Sends every due email once; failures are retried later by the database (backoff). */
export async function sendDueEmails(ports: EmailPorts, limit = 50): Promise<{ sent: number; retry: number }> {
  const rows = await ports.claim(limit);
  const sent: number[] = [];
  const retry: number[] = [];
  for (const row of rows) {
    try {
      await ports.send(renderEmail(row, ports.unsubscribeUrl));
      sent.push(row.id);
    } catch (error) {
      ports.log('email failed', { id: row.id, kind: row.kind, error: String(error) });
      retry.push(row.id);
    }
  }
  if (rows.length > 0) await finishWithRetry(ports, sent, retry);
  return { sent: sent.length, retry: retry.length };
}

// The emails are already out: losing the outcome would send them again after the lock ends.
async function finishWithRetry(ports: EmailPorts, sent: number[], retry: number[]) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ports.finish(sent, retry);
    } catch (error) {
      if (attempt >= FINISH_ATTEMPTS) throw error;
      ports.log('finish_email_batch failed, retrying', String(error));
    }
  }
}
