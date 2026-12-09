import { emailLocale, FINISH_ATTEMPTS, renderEmail, sendDueEmails, type EmailKind, type EmailPorts, type QueuedEmail } from './emails';

const KINDS: EmailKind[] = [
  'welcome', 'request_received', 'credits_purchased', 'deletion_warning', 'account_deleted', 'account_suspended', 'listing_paused',
];
const url = (t: string) => `https://fn/email-unsubscribe?t=${t}`;
const row = (over: Partial<QueuedEmail> = {}): QueuedEmail => ({
  id: 1, kind: 'welcome', to_email: 'a@b.io', locale: 'uk', data: {}, unsubscribe_token: null, ...over,
});

describe('renderEmail', () => {
  it.each(KINDS.flatMap((k) => (['uk', 'en'] as const).map((l) => [k, l] as const)))('%s in %s is neutral', (kind, locale) => {
    const mail = renderEmail(row({ kind, locale }), url);
    expect(mail.to).toBe('a@b.io');
    expect(mail.subject.length).toBeGreaterThan(3);
    expect(mail.text.length).toBeGreaterThan(10);
    expect(`${mail.subject} ${mail.text}`).not.toMatch(/boston|marriage|шлюб|жінк|women|partner|партнер/i);
    expect(mail.text).not.toMatch(/undefined|NaN|\$\{/);
  });

  it('puts the receipt amount and date, and the deletion date, in the text', () => {
    expect(renderEmail(row({ kind: 'credits_purchased', locale: 'en', data: { credits: 10, at: '2026-11-28T10:00:00Z' } }), url).text)
      .toMatch(/Credits added: 10\.[\s\S]*28 November 2026/);
    expect(renderEmail(row({ kind: 'deletion_warning', locale: 'uk', data: { delete_after: '2027-06-01' } }), url).text).toContain('2027');
    expect(renderEmail(row({ kind: 'deletion_warning', locale: 'en' }), url).text).toContain('six months');
    expect(renderEmail(row({ kind: 'credits_purchased', locale: 'uk', data: { credits: 'x', at: 'bad' } }), url).text).toContain('додано: 0');
  });

  it('points a suspension and a hidden listing to the reason in the app (B44)', () => {
    expect(renderEmail(row({ kind: 'account_suspended', locale: 'en' }), url).text).toContain('how to contest it are in the app');
    expect(renderEmail(row({ kind: 'listing_paused', locale: 'uk', data: { hidden: true } }), url).text).toContain('як його оскаржити');
    expect(renderEmail(row({ kind: 'listing_paused', locale: 'en', data: { hidden: false } }), url).text).not.toContain('contest');
  });

  it('adds a footer link and one-click headers to optional emails only', () => {
    const optional = renderEmail(row({ kind: 'request_received', locale: 'en', unsubscribe_token: 'tok' }), url);
    expect(optional.text).toContain('https://fn/email-unsubscribe?t=tok');
    expect(optional.headers).toEqual({
      'List-Unsubscribe': '<https://fn/email-unsubscribe?t=tok>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(renderEmail(row({ kind: 'welcome' }), url).headers).toBeUndefined();
  });

  it('falls back to Ukrainian for an unknown language', () => {
    expect(emailLocale('de')).toBe('uk');
    expect(emailLocale('en')).toBe('en');
    expect(renderEmail(row({ locale: 'xx', data: undefined as never }), url).subject).toBe('Ваш акаунт створено');
  });
});

describe('sendDueEmails', () => {
  const ports = (over: Partial<EmailPorts> = {}) => ({
    claim: jest.fn(async () => [row({ id: 1 }), row({ id: 2, kind: 'request_received', unsubscribe_token: 't' })]),
    finish: jest.fn(async () => {}),
    send: jest.fn(async () => {}),
    unsubscribeUrl: url,
    log: jest.fn(),
    ...over,
  });

  it('sends each email and reports what went out', async () => {
    const p = ports();
    await expect(sendDueEmails(p, 10)).resolves.toEqual({ sent: 2, retry: 0 });
    expect(p.claim).toHaveBeenCalledWith(10);
    expect(p.send).toHaveBeenCalledTimes(2);
    expect(p.finish).toHaveBeenCalledWith([1, 2], []);
  });

  it('retries failed emails later', async () => {
    const p = ports({ send: jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('422')) });
    await expect(sendDueEmails(p)).resolves.toEqual({ sent: 1, retry: 1 });
    expect(p.finish).toHaveBeenCalledWith([1], [2]);
    expect(p.log).toHaveBeenCalledWith('email failed', expect.objectContaining({ id: 2 }));
  });

  it('does nothing when nothing is due', async () => {
    const p = ports({ claim: jest.fn(async () => []) });
    await expect(sendDueEmails(p)).resolves.toEqual({ sent: 0, retry: 0 });
    expect(p.finish).not.toHaveBeenCalled();
  });

  it('retries reporting the outcome, then gives up loudly', async () => {
    const flaky = ports({ finish: jest.fn().mockRejectedValueOnce(new Error('db')).mockResolvedValueOnce(undefined) });
    await sendDueEmails(flaky);
    expect(flaky.finish).toHaveBeenCalledTimes(2);
    const down = ports({ finish: jest.fn(async () => Promise.reject(new Error('db down'))) });
    await expect(sendDueEmails(down)).rejects.toThrow('db down');
    expect(down.finish).toHaveBeenCalledTimes(FINISH_ATTEMPTS);
  });
});
