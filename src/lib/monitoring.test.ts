import { scrub as serverScrub } from '../../supabase/functions/_shared/error-report';
import { NATIVE_PRIVACY, scrub, scrubBreadcrumb, scrubEvent, startCrashReports } from './monitoring';

it('scrubs text with the same rules as the Edge Functions', () => {
  const samples = [
    'mail anna@example.com failed',
    'Authorization: Bearer abc.def-123',
    'user 00000000-0000-0000-0000-00000000000a gone',
    'jwt eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9xxxx.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk end',
    'short words stay',
    'x'.repeat(5000),
  ];
  for (const s of samples) expect(scrub(s)).toBe(serverScrub(s));
  expect(scrub('mail anna@example.com')).toBe('mail [email]');
});

it('drops the user, the request and extra data, and scrubs messages and breadcrumbs', () => {
  const event = scrubEvent({
    type: undefined,
    user: { id: 'u1', email: 'anna@example.com', ip_address: '1.2.3.4' },
    request: { url: 'https://x/?token=abc' },
    extra: { typed: 'hello' },
    message: 'failed for anna@example.com',
    exception: { values: [{ type: 'Error', value: 'row 00000000-0000-0000-0000-00000000000a' }, { type: 'Error' }] },
    breadcrumbs: [{ category: 'fetch', message: 'GET Bearer abc', data: { url: 'https://x/?id=1' } }, { category: 'navigation' }],
  });
  expect(event).toEqual({
    message: 'failed for [email]',
    exception: { values: [{ type: 'Error', value: 'row [id]' }, { type: 'Error' }] },
    breadcrumbs: [{ category: 'fetch', message: 'GET Bearer [token]' }, { category: 'navigation', message: undefined }],
  });
  expect(scrubEvent({ type: undefined })).toEqual({ breadcrumbs: undefined });
  expect(scrubBreadcrumb({ category: 'ui.click', data: { target: 'x' } })).toEqual({ category: 'ui.click', message: undefined });
});

it('starts only with a DSN, without personal data or tracing', () => {
  const sdk = { init: jest.fn() };
  expect(startCrashReports(undefined, sdk)).toBe(false);
  expect(startCrashReports('', sdk)).toBe(false);
  expect(sdk.init).not.toHaveBeenCalled();

  expect(startCrashReports('https://k@o1.ingest.de.sentry.io/2', sdk)).toBe(true);
  expect(sdk.init).toHaveBeenCalledWith(
    expect.objectContaining({
      dsn: 'https://k@o1.ingest.de.sentry.io/2',
      sendDefaultPii: false,
      tracesSampleRate: 0,
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
      ...NATIVE_PRIVACY,
    }),
  );
  // Native crashes skip beforeSend, so no native layer may collect URLs or screen contents.
  expect(Object.values(NATIVE_PRIVACY).every((on) => on === false)).toBe(true);
  expect(Object.keys(NATIVE_PRIVACY)).toEqual(
    expect.arrayContaining(['enableNetworkBreadcrumbs', 'enableAutoBreadcrumbTracking', 'enableCaptureFailedRequests', 'attachScreenshot']),
  );
});

it('reads the DSN from the environment by default', () => {
  const original = process.env.EXPO_PUBLIC_SENTRY_DSN;
  delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  try {
    expect(startCrashReports()).toBe(false);
  } finally {
    process.env.EXPO_PUBLIC_SENTRY_DSN = original;
  }
});
