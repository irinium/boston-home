// Error reports from Edge Functions to Sentry (EU region), with no SDK: one HTTP envelope per
// event. Off when SENTRY_DSN is not set. Reports carry the function name, the error type, a
// scrubbed message and stack, and never a request body, header, user id or email address.

export type Level = 'error' | 'warning';

export type ErrorReporter = {
  captureException(error: unknown, context: { fn: string; tags?: Record<string, string> }): Promise<void>;
  captureMessage(
    message: string,
    level: Level,
    context: { fn: string; fingerprint?: string[]; extra?: Record<string, unknown> },
  ): Promise<void>;
  /** A cron check-in: the monitor alerts when a run reports an error or does not happen at all. */
  checkIn(monitor: { slug: string; schedule: string; marginMinutes: number }, status: 'ok' | 'error'): Promise<void>;
};

export const noReporter: ErrorReporter = {
  async captureException() {},
  async captureMessage() {},
  async checkIn() {},
};

type Dsn = { envelopeUrl: string; publicKey: string; dsn: string };

/** Reads a Sentry DSN (https://<key>@<host>/<project>); null for anything else. */
export function parseDsn(value: string | undefined): Dsn | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    const project = url.pathname.replace(/^\/+|\/+$/g, '');
    if (url.protocol !== 'https:' || !url.username || url.password || !/^\d+$/.test(project)) return null;
    return {
      envelopeUrl: `https://${url.host}/api/${project}/envelope/`,
      publicKey: url.username,
      dsn: value.trim(),
    };
  } catch {
    return null;
  }
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
// JWTs, API keys, push and purchase tokens: long runs of token characters.
const TOKEN = /[A-Za-z0-9_-]{32,}(\.[A-Za-z0-9_-]{8,}){0,2}/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/** Removes what could identify a member or unlock something from text that goes into a report. */
export function scrub(text: string): string {
  return text
    .replace(EMAIL, '[email]')
    .replace(BEARER, 'Bearer [token]')
    .replace(UUID, '[id]')
    .replace(TOKEN, '[token]')
    .slice(0, 4000);
}

const describe = (error: unknown): { type: string; message: string; stack?: string } => {
  if (error instanceof Error) return { type: error.name || 'Error', message: error.message, stack: error.stack };
  if (error && typeof error === 'object') {
    // supabase-js errors are plain objects with code and message.
    const { code, message } = error as { code?: unknown; message?: unknown };
    return { type: typeof code === 'string' ? code : 'Error', message: typeof message === 'string' ? message : 'unknown error' };
  }
  return { type: 'Error', message: String(error) };
};

export type SentryOptions = {
  dsn: Dsn;
  environment: string;
  release?: string;
  fetch?: typeof fetch;
  now?: () => Date;
  eventId?: () => string;
};

const randomId = () => crypto.randomUUID().replace(/-/g, '');

export function sentryReporter(options: SentryOptions): ErrorReporter {
  const send = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const eventId = options.eventId ?? randomId;

  const envelope = async (type: 'event' | 'check_in', payload: (id: string, timestamp: string) => Record<string, unknown>) => {
    const id = eventId();
    const timestamp = now().toISOString();
    const head = type === 'event' ? { event_id: id, sent_at: timestamp, dsn: options.dsn.dsn } : { sent_at: timestamp, dsn: options.dsn.dsn };
    const body = [JSON.stringify(head), JSON.stringify({ type }), JSON.stringify(payload(id, timestamp))].join('\n');
    try {
      const res = await send(options.dsn.envelopeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${options.dsn.publicKey}, sentry_client=boston-home-edge/1.0`,
        },
        body,
      });
      if (!res.ok) console.error('error report not accepted', res.status);
    } catch (e) {
      // Reporting must never break the function that failed.
      console.error('error report failed', e instanceof Error ? e.message : e);
    }
  };

  const post = (event: Record<string, unknown>) =>
    envelope('event', (id, timestamp) => ({
      event_id: id,
      timestamp,
      platform: 'javascript',
      environment: options.environment,
      release: options.release,
      server_name: 'edge-functions',
      ...event,
    }));

  return {
    captureException: (error, { fn, tags }) => {
      const { type, message, stack } = describe(error);
      return post({
        level: 'error',
        tags: { function: fn, ...tags },
        exception: { values: [{ type: scrub(type), value: scrub(message) }] },
        extra: stack ? { stack: scrub(stack) } : undefined,
      });
    },
    captureMessage: (message, level, { fn, fingerprint, extra }) =>
      post({ level, tags: { function: fn }, message: { formatted: scrub(message) }, fingerprint, extra }),
    checkIn: ({ slug, schedule, marginMinutes }, status) =>
      envelope('check_in', (id) => ({
        check_in_id: id,
        monitor_slug: slug,
        status,
        environment: options.environment,
        monitor_config: {
          schedule: { type: 'crontab', value: schedule },
          checkin_margin: marginMinutes,
          max_runtime: marginMinutes,
          timezone: 'Etc/UTC',
        },
      })),
  };
}

/** The reporter for this deployment: Sentry when SENTRY_DSN is a valid DSN, otherwise none. */
export function reporterFromEnv(env: (name: string) => string | undefined, fetchImpl?: typeof fetch): ErrorReporter {
  const dsn = parseDsn(env('SENTRY_DSN'));
  if (!dsn) return noReporter;
  return sentryReporter({
    dsn,
    environment: env('SENTRY_ENVIRONMENT') || 'production',
    release: env('SENTRY_RELEASE') || undefined,
    fetch: fetchImpl,
  });
}

type Handler = (req: Request) => Response | Promise<Response>;

/**
 * Wraps a function's handler: an exception is reported and answered with a plain 500, so no
 * stack trace or internal message reaches the client. Responses the handler returns itself,
 * including its own 4xx and 5xx answers, pass through unchanged.
 */
export function withErrorReporting(fn: string, reporter: ErrorReporter, handler: Handler): Handler {
  return async (req) => {
    try {
      return await handler(req);
    } catch (error) {
      console.error(`${fn} failed`, describe(error).message);
      await reporter.captureException(error, { fn });
      return new Response(JSON.stringify({ error: 'internal' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  };
}
