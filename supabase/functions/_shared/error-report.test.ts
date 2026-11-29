import { noReporter, parseDsn, reporterFromEnv, scrub, sentryReporter, withErrorReporting } from './error-report';

const DSN = 'https://abc123@o42.ingest.de.sentry.io/4509';

function capture() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return new Response(null, { status: 200 });
  }) as unknown as typeof fetch;
  const items = () => calls.map((c) => String(c.init.body).split('\n').map((l) => JSON.parse(l)));
  return { calls, fetchImpl, items };
}

const reporter = (fetchImpl: typeof fetch) =>
  sentryReporter({
    dsn: parseDsn(DSN)!,
    environment: 'production',
    release: '1.0.0',
    fetch: fetchImpl,
    now: () => new Date('2026-11-29T10:00:00Z'),
    eventId: () => 'e'.repeat(32),
  });

describe('parseDsn', () => {
  it('reads the envelope URL and the public key', () => {
    expect(parseDsn(` ${DSN} `)).toEqual({
      envelopeUrl: 'https://o42.ingest.de.sentry.io/api/4509/envelope/',
      publicKey: 'abc123',
      dsn: DSN,
    });
  });

  it('refuses anything that is not an https DSN with a key and a numeric project', () => {
    for (const bad of [undefined, '', 'nope', 'http://k@host/1', 'https://host/1', 'https://k@host/', 'https://k:s@host/1', 'https://k@host/abc']) {
      expect(parseDsn(bad)).toBeNull();
    }
  });
});

it('scrubs emails, bearer tokens, ids and long tokens, and caps the length', () => {
  expect(scrub('mail anna@example.com failed')).toBe('mail [email] failed');
  expect(scrub('Authorization: Bearer abc.def-123')).toBe('Authorization: Bearer [token]');
  expect(scrub('user 00000000-0000-0000-0000-00000000000a gone')).toBe('user [id] gone');
  expect(scrub('jwt eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9xxxx.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk end')).toBe('jwt [token] end');
  expect(scrub('push ExponentPushToken[' + 'x'.repeat(40) + ']')).toBe('push ExponentPushToken[[token]]');
  expect(scrub('short words stay')).toBe('short words stay');
  expect(scrub('a'.repeat(5000).split('').join(' ')).length).toBe(4000);
});

describe('sentryReporter', () => {
  it('sends an exception as one envelope with the function tag and a scrubbed message and stack', async () => {
    const { calls, fetchImpl, items } = capture();
    const error = new TypeError('no row for anna@example.com');
    error.stack = 'TypeError: no row for anna@example.com\n    at handler (index.ts:10)';
    await reporter(fetchImpl).captureException(error, { fn: 'notify', tags: { step: 'claim' } });

    expect(calls[0].url).toBe('https://o42.ingest.de.sentry.io/api/4509/envelope/');
    expect((calls[0].init.headers as Record<string, string>)['X-Sentry-Auth']).toBe(
      'Sentry sentry_version=7, sentry_key=abc123, sentry_client=boston-home-edge/1.0',
    );
    const [head, item, event] = items()[0];
    expect(head).toEqual({ event_id: 'e'.repeat(32), sent_at: '2026-11-29T10:00:00.000Z', dsn: DSN });
    expect(item).toEqual({ type: 'event' });
    expect(event).toMatchObject({
      level: 'error',
      environment: 'production',
      release: '1.0.0',
      tags: { function: 'notify', step: 'claim' },
      exception: { values: [{ type: 'TypeError', value: 'no row for [email]' }] },
      extra: { stack: 'TypeError: no row for [email]\n    at handler (index.ts:10)' },
    });
    expect(JSON.stringify(event)).not.toContain('anna@');
  });

  it('describes supabase-js errors and thrown values', async () => {
    const { fetchImpl, items } = capture();
    const r = reporter(fetchImpl);
    await r.captureException({ code: '42501', message: 'permission denied' }, { fn: 'f' });
    await r.captureException({}, { fn: 'f' });
    await r.captureException('boom', { fn: 'f' });
    const values = items().map((e) => e[2].exception.values[0]);
    expect(values).toEqual([
      { type: '42501', value: 'permission denied' },
      { type: 'Error', value: 'unknown error' },
      { type: 'Error', value: 'boom' },
    ]);
    expect(items()[2][2].extra).toBeUndefined();
  });

  it('sends a message with a fingerprint, and a cron check-in', async () => {
    const { fetchImpl, items } = capture();
    const r = reporter(fetchImpl);
    await r.captureMessage('3 emails overdue', 'warning', { fn: 'health-check', fingerprint: ['health', 'email_backlog'], extra: { count: 3 } });
    await r.checkIn({ slug: 'health-check', schedule: '*/5 * * * *', marginMinutes: 5 }, 'ok');

    expect(items()[0][2]).toMatchObject({
      level: 'warning',
      tags: { function: 'health-check' },
      message: { formatted: '3 emails overdue' },
      fingerprint: ['health', 'email_backlog'],
      extra: { count: 3 },
    });
    const [head, item, checkIn] = items()[1];
    expect(head).toEqual({ sent_at: '2026-11-29T10:00:00.000Z', dsn: DSN });
    expect(item).toEqual({ type: 'check_in' });
    expect(checkIn).toEqual({
      check_in_id: 'e'.repeat(32),
      monitor_slug: 'health-check',
      status: 'ok',
      environment: 'production',
      monitor_config: { schedule: { type: 'crontab', value: '*/5 * * * *' }, checkin_margin: 5, max_runtime: 5, timezone: 'Etc/UTC' },
    });
  });

  it('never throws when Sentry is down or refuses the report', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const down = jest.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const refused = jest.fn(async () => new Response(null, { status: 429 })) as unknown as typeof fetch;
    await expect(reporter(down).captureException(new Error('x'), { fn: 'f' })).resolves.toBeUndefined();
    await expect(reporter(refused).captureMessage('m', 'error', { fn: 'f' })).resolves.toBeUndefined();
    await expect(reporter((async () => { throw 'raw'; }) as unknown as typeof fetch).checkIn({ slug: 's', schedule: '* * * * *', marginMinutes: 1 }, 'error')).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith('error report not accepted', 429);
    spy.mockRestore();
  });

  it('uses the global fetch and random event ids by default', async () => {
    const original = globalThis.fetch;
    const fetchMock = jest.fn(async () => new Response(null, { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      await sentryReporter({ dsn: parseDsn(DSN)!, environment: 'staging' }).captureMessage('m', 'error', { fn: 'f' });
      const body = String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body);
      expect(JSON.parse(body.split('\n')[0]).event_id).toMatch(/^[0-9a-f]{32}$/);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('reporterFromEnv', () => {
  it('is off without a valid DSN', async () => {
    expect(reporterFromEnv(() => undefined)).toBe(noReporter);
    expect(reporterFromEnv(() => 'not a dsn')).toBe(noReporter);
    await expect(noReporter.captureException(new Error('x'), { fn: 'f' })).resolves.toBeUndefined();
    await expect(noReporter.captureMessage('m', 'error', { fn: 'f' })).resolves.toBeUndefined();
    await expect(noReporter.checkIn({ slug: 's', schedule: '* * * * *', marginMinutes: 1 }, 'ok')).resolves.toBeUndefined();
  });

  it('reads the DSN, environment and release', async () => {
    const { fetchImpl, items } = capture();
    const env: Record<string, string> = { SENTRY_DSN: DSN, SENTRY_ENVIRONMENT: 'staging', SENTRY_RELEASE: '2.0.0' };
    await reporterFromEnv((k) => env[k], fetchImpl).captureMessage('m', 'error', { fn: 'f' });
    expect(items()[0][2]).toMatchObject({ environment: 'staging', release: '2.0.0' });

    await reporterFromEnv((k) => (k === 'SENTRY_DSN' ? DSN : undefined), fetchImpl).captureMessage('m', 'error', { fn: 'f' });
    expect(items()[1][2].environment).toBe('production');
    expect(items()[1][2].release).toBeUndefined();
  });
});

describe('withErrorReporting', () => {
  it('passes responses through, and reports a thrown error as a plain 500', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const reporter = { captureException: jest.fn(async () => {}), captureMessage: jest.fn(), checkIn: jest.fn() };
    const ok = withErrorReporting('f', reporter, async () => new Response('fine', { status: 418 }));
    expect((await ok(new Request('https://x/'))).status).toBe(418);
    expect(reporter.captureException).not.toHaveBeenCalled();

    const error = new Error('db down at Bearer secret-token');
    const failing = withErrorReporting('notify', reporter, () => {
      throw error;
    });
    const res = await failing(new Request('https://x/'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'internal' });
    expect(reporter.captureException).toHaveBeenCalledWith(error, { fn: 'notify' });
    spy.mockRestore();
  });
});
