// Crash reports from the app to Sentry (EU region). Off when EXPO_PUBLIC_SENTRY_DSN is not set.
// Reports carry the error, the stack, the app version and the device model and OS, and never the
// account id, email address, IP address, request contents or anything typed into the app.
// Edge Functions report through supabase/functions/_shared/error-report.ts; see docs/monitoring.md.
import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

type SentryEvent = Parameters<NonNullable<Sentry.ReactNativeOptions['beforeSend']>>[0];
type Breadcrumb = Parameters<NonNullable<Sentry.ReactNativeOptions['beforeBreadcrumb']>>[0];

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const TOKEN = /[A-Za-z0-9_-]{32,}(\.[A-Za-z0-9_-]{8,}){0,2}/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/** Same rules as scrub() in supabase/functions/_shared/error-report.ts; a test keeps them in step. */
export function scrub(text: string): string {
  return text
    .replace(EMAIL, '[email]')
    .replace(BEARER, 'Bearer [token]')
    .replace(UUID, '[id]')
    .replace(TOKEN, '[token]')
    .slice(0, 4000);
}

/** Removes what could identify a member from a crash report before it leaves the phone. */
export function scrubEvent(event: SentryEvent): SentryEvent {
  delete event.user;
  delete event.request;
  delete event.extra;
  if (event.message) event.message = scrub(event.message);
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = scrub(value.value);
  }
  event.breadcrumbs = event.breadcrumbs?.map(scrubBreadcrumb);
  return event;
}

/**
 * Keeps what happened before a crash (navigation, a tap, a failed request) without the URLs,
 * parameters or console text that could carry an id, a token or what the member typed.
 */
export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  const { data: _data, ...rest } = crumb;
  return { ...rest, message: crumb.message === undefined ? undefined : scrub(crumb.message) };
}

/**
 * Native SDK options that keep native crash reports free of request URLs and screen contents.
 * The server-side scrubbing rules in docs/monitoring.md are the backstop for exception texts.
 */
export const NATIVE_PRIVACY = {
  enableNetworkBreadcrumbs: false, // iOS: a breadcrumb per HTTP request, with its URL
  enableAutoBreadcrumbTracking: false, // iOS: system events and screen names
  enableNetworkEventBreadcrumbs: false, // Android: connectivity changes
  enableActivityLifecycleBreadcrumbs: false,
  enableAppLifecycleBreadcrumbs: false,
  enableSystemEventBreadcrumbs: false,
  enableAppComponentBreadcrumbs: false,
  enableCaptureFailedRequests: false, // would attach failed request URLs on iOS
  attachScreenshot: false,
  attachViewHierarchy: false,
} satisfies Sentry.ReactNativeOptions;

type Sdk = Pick<typeof Sentry, 'init'>;

/** Starts crash reporting; returns false (and does nothing) without a DSN. */
export function startCrashReports(dsn: string | undefined = process.env.EXPO_PUBLIC_SENTRY_DSN, sdk: Sdk = Sentry): boolean {
  if (!dsn) return false;
  sdk.init({
    dsn,
    environment: __DEV__ ? 'development' : 'production',
    release: Constants.expoConfig?.version,
    sendDefaultPii: false,
    // Errors and crashes only: no performance tracing, replays or user feedback.
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    // Native crash reports are sent by the native SDKs and never pass through beforeSend, so
    // the native layers must not collect anything that scrubEvent would have to remove.
    // Breadcrumbs from JS still reach native crashes, after beforeBreadcrumb has scrubbed them.
    ...NATIVE_PRIVACY,
  });
  return true;
}
