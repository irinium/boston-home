import { evaluateHealth, HEALTH_MONITOR, runHealthCheck, type HealthReport } from './health';

const healthy: HealthReport = {
  cron_failures: [],
  stale_room_closures: 0,
  push_backlog: 0,
  email_backlog: 0,
  email_failed: 0,
  photo_hash_backlog: 0,
  moderator_alert_backlog: 0,
};

const reporter = () => ({ captureException: jest.fn(async () => {}), captureMessage: jest.fn(async () => {}), checkIn: jest.fn(async () => {}) });

describe('evaluateHealth', () => {
  it('finds nothing in a healthy report', () => {
    expect(evaluateHealth(healthy)).toEqual([]);
  });

  it('raises one problem per failed cron job, with its scrubbed last error', () => {
    const problems = evaluateHealth({
      ...healthy,
      cron_failures: [
        { job: 'notify', failures: 3, last_error: 'ERROR: secret for anna@example.com missing' },
        { job: 'send-emails', failures: 1, last_error: null },
      ],
    });
    expect(problems).toEqual([
      {
        check: 'cron:notify',
        level: 'error',
        message: 'cron job notify failed 3 time(s) in the last 15 minutes',
        extra: { last_error: 'ERROR: secret for [email] missing' },
      },
      { check: 'cron:send-emails', level: 'error', message: 'cron job send-emails failed 1 time(s) in the last 15 minutes', extra: { last_error: null } },
    ]);
  });

  it('raises the backlogs above their thresholds, with their level', () => {
    const problems = evaluateHealth({ ...healthy, stale_room_closures: 2, push_backlog: 5, email_backlog: 1, email_failed: 4, photo_hash_backlog: 7, moderator_alert_backlog: 1 });
    expect(problems.map((p) => [p.check, p.level, p.extra])).toEqual([
      ['stale_room_closures', 'error', { count: 2 }],
      ['push_backlog', 'error', { count: 5 }],
      ['email_backlog', 'error', { count: 1 }],
      ['email_failed', 'warning', { count: 4 }],
      ['photo_hash_backlog', 'warning', { count: 7 }],
      ['moderator_alert_backlog', 'error', { count: 1 }],
    ]);
    expect(problems[0].message).toBe('2 video rooms not closed after 5 minutes (video-cleanup is not running)');
  });

  it('takes other thresholds, and treats missing fields as zero', () => {
    const thresholds = { stale_room_closures: 0, push_backlog: 10, email_backlog: 10, email_failed: 0, photo_hash_backlog: 0, moderator_alert_backlog: 0 };
    expect(evaluateHealth({ ...healthy, push_backlog: 10 }, thresholds)).toEqual([]);
    expect(evaluateHealth({} as HealthReport)).toEqual([]);
  });
});

describe('runHealthCheck', () => {
  it('checks in ok when everything is healthy', async () => {
    const r = reporter();
    expect(await runHealthCheck({ report: async () => healthy, reporter: r })).toEqual({ ok: true, problems: [] });
    expect(r.captureMessage).not.toHaveBeenCalled();
    expect(r.checkIn).toHaveBeenCalledWith(HEALTH_MONITOR, 'ok');
  });

  it('alerts each problem with a stable fingerprint and checks in as an error', async () => {
    const r = reporter();
    const result = await runHealthCheck({ report: async () => ({ ...healthy, push_backlog: 2, email_failed: 1 }), reporter: r });
    expect(result).toEqual({ ok: false, problems: ['push_backlog', 'email_failed'] });
    expect(r.captureMessage).toHaveBeenCalledWith(expect.stringContaining('push notifications overdue'), 'error', {
      fn: 'health-check',
      fingerprint: ['health', 'push_backlog'],
      extra: { count: 2 },
    });
    expect(r.checkIn).toHaveBeenCalledWith(HEALTH_MONITOR, 'error');
  });

  it('checks in ok when only warnings are found', async () => {
    const r = reporter();
    await runHealthCheck({ report: async () => ({ ...healthy, photo_hash_backlog: 1 }), reporter: r });
    expect(r.captureMessage).toHaveBeenCalledTimes(1);
    expect(r.checkIn).toHaveBeenCalledWith(HEALTH_MONITOR, 'ok');
  });

  it('reports a failing health report and checks in as an error', async () => {
    const r = reporter();
    const error = new Error('db down');
    const result = await runHealthCheck({
      report: async () => {
        throw error;
      },
      reporter: r,
    });
    expect(result).toEqual({ ok: false, problems: ['health_report'] });
    expect(r.captureException).toHaveBeenCalledWith(error, { fn: 'health-check' });
    expect(r.checkIn).toHaveBeenCalledWith(HEALTH_MONITOR, 'error');
  });
});
