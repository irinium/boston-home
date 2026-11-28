import {
  confirmWaitlist,
  isValidEmail,
  joinWaitlist,
  leaveWaitlist,
  normalizeEmail,
  pickLocale,
  TIMEOUT_MS,
  tokenFromHash,
} from './waitlist.js';

const deps = (fetch) => ({ supabaseUrl: 'https://p.supabase.co', supabaseAnonKey: 'anon', fetch });
const reply = (ok, body, status = ok ? 202 : 400) => jest.fn().mockResolvedValue({ ok, status, json: () => Promise.resolve(body) });
const TOKEN = 'a'.repeat(64);

describe('email', () => {
  it('normalises spacing and case', () => {
    expect(normalizeEmail('  Olena@Example.COM ')).toBe('olena@example.com');
    expect(normalizeEmail(undefined)).toBe('');
  });

  it.each(['olena@example.com', 'a.b+c@mail.co.uk', ' X@Y.IO '])('accepts %s', (e) => {
    expect(isValidEmail(e)).toBe(true);
  });

  it.each(['', 'olena', 'olena@', '@example.com', 'a@b', 'a b@c.io', `${'a'.repeat(250)}@x.io`])(
    'refuses %p',
    (e) => {
      expect(isValidEmail(e)).toBe(false);
    },
  );
});

describe('pickLocale', () => {
  it('prefers ?lang=, then the saved choice, then the browser', () => {
    expect(pickLocale({ query: '?lang=en', saved: 'uk', languages: ['uk'] })).toBe('en');
    expect(pickLocale({ query: '', saved: 'en', languages: ['uk'] })).toBe('en');
    expect(pickLocale({ languages: ['de-DE', 'en-GB'] })).toBe('en');
    expect(pickLocale({ languages: ['uk-UA'] })).toBe('uk');
  });

  it('falls back to Ukrainian', () => {
    expect(pickLocale({ query: '?lang=fr', saved: 'xx', languages: ['de'] })).toBe('uk');
    expect(pickLocale({})).toBe('uk');
  });
});

describe('joinWaitlist', () => {
  it('posts the normalised address to the waitlist function with the anon key', async () => {
    const fetch = reply(true, { ok: true });
    await expect(joinWaitlist(deps(fetch), ' Olena@Example.com', 'en')).resolves.toBe('joined');
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://p.supabase.co/functions/v1/waitlist');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ apikey: 'anon', Authorization: 'Bearer anon' });
    expect(JSON.parse(init.body)).toEqual({ email: 'olena@example.com', locale: 'en' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('does not call the server for an invalid address', async () => {
    const fetch = reply(true, null);
    await expect(joinWaitlist(deps(fetch), 'nope', 'uk')).resolves.toBe('invalid');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [400, { error: 'invalid_email' }, 'invalid'],
    [429, { error: 'busy' }, 'busy'],
    [500, { error: 'failed' }, 'error'],
    [400, null, 'error'],
  ])('maps status %i %p to %s', async (status, body, result) => {
    await expect(joinWaitlist(deps(reply(false, body, status)), 'a@b.io', 'uk')).resolves.toBe(result);
  });

  it('treats an unreadable error body as an error', async () => {
    const fetch = jest.fn().mockResolvedValue({ ok: false, status: 502, json: () => Promise.reject(new Error('html')) });
    await expect(joinWaitlist(deps(fetch), 'a@b.io', 'uk')).resolves.toBe('error');
  });

  it('turns network failures and timeouts into an error', async () => {
    const fetch = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(joinWaitlist(deps(fetch), 'a@b.io', 'uk')).resolves.toBe('error');
  });

  it('uses the given timeout, or 15 s', async () => {
    const spy = jest.spyOn(AbortSignal, 'timeout');
    await joinWaitlist({ ...deps(reply(true, null)), timeoutMs: 50 }, 'a@b.io', 'uk');
    await joinWaitlist(deps(reply(true, null)), 'a@b.io', 'uk');
    expect(spy.mock.calls).toEqual([[50], [TIMEOUT_MS]]);
    spy.mockRestore();
  });
});

describe('links', () => {
  it('reads only a well-formed token from the fragment', () => {
    expect(tokenFromHash(`#token=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(`token=${TOKEN}&x=1`)).toBe(TOKEN);
    expect(tokenFromHash('#token=abc')).toBeNull();
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash(undefined)).toBeNull();
  });

  it('confirms through the RPC', async () => {
    const fetch = reply(true, true, 200);
    await expect(confirmWaitlist(deps(fetch), TOKEN)).resolves.toBe('confirmed');
    expect(fetch.mock.calls[0][0]).toBe('https://p.supabase.co/rest/v1/rpc/confirm_waitlist');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ p_token: TOKEN });
    await expect(confirmWaitlist(deps(reply(true, false, 200)), TOKEN)).resolves.toBe('expired');
    await expect(confirmWaitlist(deps(reply(false, null, 500)), TOKEN)).resolves.toBe('error');
    await expect(confirmWaitlist(deps(jest.fn().mockRejectedValue(new Error('x'))), TOKEN)).resolves.toBe('error');
  });

  it('removes through the RPC', async () => {
    const fetch = reply(true, null, 204);
    await expect(leaveWaitlist(deps(fetch), TOKEN)).resolves.toBe('removed');
    expect(fetch.mock.calls[0][0]).toBe('https://p.supabase.co/rest/v1/rpc/leave_waitlist');
    await expect(leaveWaitlist(deps(reply(false, null, 500)), TOKEN)).resolves.toBe('error');
    await expect(leaveWaitlist(deps(jest.fn().mockRejectedValue(new Error('x'))), TOKEN)).resolves.toBe('error');
  });
});
