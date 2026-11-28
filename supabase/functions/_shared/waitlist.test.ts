import { clientIp, confirmationMail, corsHeaders, handleWaitlist, type WaitlistPorts } from './waitlist';

const CONFIG = { pageUrl: 'https://wait.example/', allowedOrigin: 'https://wait.example' };

function ports(over: Partial<WaitlistPorts> = {}) {
  const pending: Promise<unknown>[] = [];
  const p = {
    request: jest.fn(async () => true),
    mailFailed: jest.fn(async () => {}),
    mail: jest.fn(async () => {}),
    newToken: jest.fn(() => 'secret-token'),
    sha256: jest.fn(async () => new Uint8Array([1, 2, 3])),
    clientKey: jest.fn(async (ip: string) => `key(${ip})`),
    later: jest.fn((work: Promise<unknown>) => void pending.push(work)),
    log: jest.fn(),
    ...over,
  };
  return { p, settle: () => Promise.all(pending) };
}

const post = (body: unknown, headers: Record<string, string> = { 'x-forwarded-for': '198.51.100.20, 203.0.113.7' }) =>
  new Request('https://fn/waitlist', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });

describe('handleWaitlist', () => {
  it('answers CORS preflight', async () => {
    const { p } = ports();
    const res = await handleWaitlist(new Request('https://fn/waitlist', { method: 'OPTIONS' }), p, CONFIG);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://wait.example');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('apikey');
  });

  it('refuses other methods', async () => {
    const { p } = ports();
    const res = await handleWaitlist(new Request('https://fn/waitlist'), p, CONFIG);
    expect(res.status).toBe(405);
  });

  it('records the attempt under a keyed hash of the IP and mails the link after answering', async () => {
    const { p, settle } = ports();
    const res = await handleWaitlist(post({ email: ' Olena@Example.com', locale: 'en' }), p, CONFIG);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://wait.example');
    expect(p.clientKey).toHaveBeenCalledWith('203.0.113.7');
    expect(p.sha256).toHaveBeenCalledWith('secret-token');
    expect(p.request).toHaveBeenCalledWith(' Olena@Example.com', 'en', 'key(203.0.113.7)', new Uint8Array([1, 2, 3]));
    expect(p.later).toHaveBeenCalledTimes(1);
    await settle();
    expect(p.mail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'olena@example.com', text: expect.stringContaining('https://wait.example/manage.html#token=secret-token') }),
    );
  });

  it('gives the same answer and sends nothing when the database says no mail is due', async () => {
    const { p } = ports({ request: jest.fn(async () => false) });
    const res = await handleWaitlist(post({ email: 'a@b.io', locale: 'uk' }), p, CONFIG);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true });
    expect(p.later).not.toHaveBeenCalled();
  });

  it('lets her retry at once when the mail fails', async () => {
    const { p, settle } = ports({ mail: jest.fn(async () => Promise.reject(new Error('provider down'))) });
    await handleWaitlist(post({ email: 'a@b.io', locale: 'uk' }), p, CONFIG);
    await settle();
    expect(p.mailFailed).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]));
    expect(p.log).toHaveBeenCalledWith('waitlist mail failed', expect.any(Error));
  });

  it('logs when even the retry marker cannot be saved', async () => {
    const { p, settle } = ports({
      mail: jest.fn(async () => Promise.reject(new Error('down'))),
      mailFailed: jest.fn(async () => Promise.reject(new Error('db down'))),
    });
    await handleWaitlist(post({ email: 'a@b.io', locale: 'uk' }), p, CONFIG);
    await settle();
    expect(p.log).toHaveBeenCalledWith('waitlist mail_failed not recorded', expect.any(Error));
  });

  it.each([
    [{ message: 'invalid_email' }, 400, 'invalid_email'],
    [new Error('waitlist_busy'), 429, 'busy'],
    [new Error('connection refused'), 500, 'failed'],
    ['weird', 500, 'failed'],
  ])('maps %p to %i', async (error, status, code) => {
    const { p } = ports({ request: jest.fn(async () => Promise.reject(error)) });
    const res = await handleWaitlist(post({ email: 'a@b.io', locale: 'uk' }), p, CONFIG);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: code });
  });

  it.each([['not json'], [{ email: 'a@b.io', locale: 'de' }], [{ email: 'a@b.io' }]])('refuses a bad body %p', async (body) => {
    const { p } = ports();
    const res = await handleWaitlist(post(body), p, CONFIG);
    expect(res.status).toBe(400);
    expect(p.request).not.toHaveBeenCalled();
  });

  it('passes a non-string email on as empty, for the database to refuse', async () => {
    const { p } = ports();
    await handleWaitlist(post({ email: 42, locale: 'uk' }), p, CONFIG);
    expect(p.request).toHaveBeenCalledWith('', 'uk', expect.any(String), expect.any(Uint8Array));
  });
});

describe('helpers', () => {
  it('reads the client IP from the gateway headers', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': ' 198.51.100.9 , 198.51.100.2 ' }))).toBe('198.51.100.2');
    expect(clientIp(new Headers({ 'cf-connecting-ip': '198.51.100.4', 'x-forwarded-for': '1.2.3.4, 198.51.100.4' }))).toBe(
      '198.51.100.4',
    );
    expect(clientIp(new Headers({ 'x-real-ip': '198.51.100.3' }))).toBe('198.51.100.3');
    expect(clientIp(new Headers())).toBe('unknown');
  });

  it('ignores the X-Forwarded-For entries a caller forges in front of the gateway', () => {
    const forged = ['1.1.1.1', '2.2.2.2', '3.3.3.3'].map((fake) =>
      clientIp(new Headers({ 'x-forwarded-for': `${fake}, 203.0.113.50` })),
    );
    expect(new Set(forged)).toEqual(new Set(['203.0.113.50']));
  });

  it('writes neutral mails in both languages with the link and the 48-hour promise', () => {
    for (const locale of ['uk', 'en'] as const) {
      const mail = confirmationMail('a@b.io', locale, 'https://x/manage.html#token=t');
      expect(mail.to).toBe('a@b.io');
      expect(mail.text).toContain('https://x/manage.html#token=t');
      expect(mail.text).toContain('48');
    }
    expect(confirmationMail('a@b.io', 'uk', 'l').subject).toContain('підтвердіть');
  });

  it('builds CORS headers for the configured origin', () => {
    expect(corsHeaders('*')['Access-Control-Allow-Origin']).toBe('*');
  });
});
