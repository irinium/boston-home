// Health checks (T47): turns public.health_report() into alerts. Pure apart from the ports.

import { type ErrorReporter, scrub } from './error-report.ts';

export type HealthReport = {
  cron_failures: { job: string; failures: number; last_error: string | null }[];
  stale_room_closures: number;
  push_backlog: number;
  email_backlog: number;
  email_failed: number;
  photo_hash_backlog: number;
  moderator_alert_backlog: number;
};

export type Problem = {
  /** Stable name of the check; also the Sentry fingerprint, so repeats group into one issue. */
  check: string;
  message: string;
  level: 'error' | 'warning';
  extra?: Record<string, unknown>;
};

/** Counts above these raise an alert. Zero means any row at all is a problem. */
export const THRESHOLDS = {
  stale_room_closures: 0,
  push_backlog: 0,
  email_backlog: 0,
  email_failed: 0,
  photo_hash_backlog: 0,
  moderator_alert_backlog: 0,
} as const;

const COUNTS: { key: keyof typeof THRESHOLDS; level: Problem['level']; what: string }[] = [
  // An open video room after the meeting ended is a privacy problem, not just a backlog.
  { key: 'stale_room_closures', level: 'error', what: 'video rooms not closed after 5 minutes (video-cleanup is not running)' },
  { key: 'push_backlog', level: 'error', what: 'push notifications overdue by more than 10 minutes (notify is not running)' },
  { key: 'email_backlog', level: 'error', what: 'emails overdue by more than 10 minutes (send-emails is not running)' },
  { key: 'email_failed', level: 'warning', what: 'emails that used up their attempts in the last day' },
  { key: 'photo_hash_backlog', level: 'warning', what: 'new photos not hashed after 10 minutes (photo-hash is not running)' },
  // A serious report nobody hears about is a safety problem.
  {
    key: 'moderator_alert_backlog',
    level: 'error',
    what: 'serious-report alerts unsent after 15 minutes (moderator-alerts is not running, email fails or no moderator address)',
  },
];

export function evaluateHealth(report: HealthReport, thresholds: Record<keyof typeof THRESHOLDS, number> = THRESHOLDS): Problem[] {
  const problems: Problem[] = [];
  for (const failure of report.cron_failures ?? []) {
    problems.push({
      check: `cron:${failure.job}`,
      level: 'error',
      message: `cron job ${failure.job} failed ${failure.failures} time(s) in the last 15 minutes`,
      extra: { last_error: failure.last_error === null ? null : scrub(failure.last_error) },
    });
  }
  for (const { key, level, what } of COUNTS) {
    const n = Number(report[key] ?? 0);
    if (n > thresholds[key]) problems.push({ check: key, level, message: `${n} ${what}`, extra: { count: n } });
  }
  return problems;
}

export type HealthPorts = {
  report(): Promise<HealthReport>;
  reporter: ErrorReporter;
};

/** The Sentry cron monitor for this job; it alerts when a run fails or is missed. */
export const HEALTH_MONITOR = { slug: 'health-check', schedule: '*/5 * * * *', marginMinutes: 5 };

export type HealthResult = { ok: boolean; problems: string[] };

export async function runHealthCheck(ports: HealthPorts): Promise<HealthResult> {
  let problems: Problem[];
  try {
    problems = evaluateHealth(await ports.report());
  } catch (error) {
    await ports.reporter.captureException(error, { fn: 'health-check' });
    await ports.reporter.checkIn(HEALTH_MONITOR, 'error');
    return { ok: false, problems: ['health_report'] };
  }
  for (const p of problems) {
    await ports.reporter.captureMessage(p.message, p.level, { fn: 'health-check', fingerprint: ['health', p.check], extra: p.extra });
  }
  await ports.reporter.checkIn(HEALTH_MONITOR, problems.some((p) => p.level === 'error') ? 'error' : 'ok');
  return { ok: problems.length === 0, problems: problems.map((p) => p.check) };
}
