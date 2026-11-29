import {
  FINISH_ATTEMPTS,
  renderModeratorAlert,
  sendModeratorAlerts,
  utcStamp,
  type ModeratorAlert,
  type ModeratorAlertPorts,
} from './moderator-alerts';

const alert = (over: Partial<ModeratorAlert> = {}): ModeratorAlert => ({
  id: 1,
  kind: 'new_report',
  report_created_at: '2026-11-28T21:05:00Z',
  respond_by: '2026-11-29T21:05:00Z',
  recipients: ['mod@example.com'],
  ...over,
});

describe('renderModeratorAlert', () => {
  it.each(['new_report', 'overdue_report'] as const)('%s names the times in UTC, both languages and the panel', (kind) => {
    const mail = renderModeratorAlert(alert({ kind }), 'mod@example.com', 'https://admin.example');
    expect(mail.to).toBe('mod@example.com');
    expect(mail.subject).toMatch(/\/ /);
    expect(mail.text).toContain('28.11.2026 21:05 UTC');
    expect(mail.text).toContain('29.11.2026 21:05 UTC');
    expect(mail.text).toMatch(/скарг/);
    expect(mail.text).toMatch(/report/);
    expect(mail.text).toContain('https://admin.example');
    expect(mail.text).not.toMatch(/undefined|NaN|\$\{/);
  });

  it('leaves the link out when no panel URL is set', () => {
    expect(renderModeratorAlert(alert(), 'm@x.io', '').text).not.toContain('http');
  });

  it('shows a dash for an unreadable time', () => {
    expect(utcStamp('nope')).toBe('—');
    expect(utcStamp('2027-01-05T03:07:00Z')).toBe('05.01.2027 03:07 UTC');
  });
});

describe('sendModeratorAlerts', () => {
  const ports = (over: Partial<ModeratorAlertPorts> = {}) => ({
    claim: jest.fn(async () => [alert({ id: 1, recipients: ['a@x.io', 'b@x.io'] }), alert({ id: 2, kind: 'overdue_report' })]),
    finish: jest.fn(async () => {}),
    send: jest.fn(async () => {}),
    panelUrl: 'https://admin.example',
    log: jest.fn(),
    ...over,
  });

  it('sends every alert to every recipient and reports what went out', async () => {
    const p = ports();
    await expect(sendModeratorAlerts(p, 5)).resolves.toEqual({ sent: 2, retry: 0 });
    expect(p.claim).toHaveBeenCalledWith(5);
    expect(p.send.mock.calls.map(([m]) => m.to)).toEqual(['a@x.io', 'b@x.io', 'mod@example.com']);
    expect(p.finish).toHaveBeenCalledWith([1, 2], []);
  });

  it('retries an alert when any recipient failed', async () => {
    const send = jest.fn(async (m: { to: string }) => {
      if (m.to === 'b@x.io') throw new Error('500');
    });
    const p = ports({ send });
    await expect(sendModeratorAlerts(p)).resolves.toEqual({ sent: 1, retry: 1 });
    expect(p.finish).toHaveBeenCalledWith([2], [1]);
    expect(p.log).toHaveBeenCalledWith('moderator alert failed', expect.objectContaining({ id: 1 }));
  });

  it('retries an alert without recipients instead of dropping it', async () => {
    const p = ports({ claim: jest.fn(async () => [alert({ recipients: [] })]) });
    await expect(sendModeratorAlerts(p)).resolves.toEqual({ sent: 0, retry: 1 });
    expect(p.send).not.toHaveBeenCalled();
  });

  it('does nothing when nothing is due', async () => {
    const p = ports({ claim: jest.fn(async () => []) });
    await expect(sendModeratorAlerts(p)).resolves.toEqual({ sent: 0, retry: 0 });
    expect(p.finish).not.toHaveBeenCalled();
  });

  it('retries reporting the outcome, then gives up loudly', async () => {
    const flaky = jest.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue(undefined);
    await expect(sendModeratorAlerts(ports({ finish: flaky }))).resolves.toEqual({ sent: 2, retry: 0 });
    expect(flaky).toHaveBeenCalledTimes(2);

    const broken = jest.fn().mockRejectedValue(new Error('down'));
    await expect(sendModeratorAlerts(ports({ finish: broken }))).rejects.toThrow('down');
    expect(broken).toHaveBeenCalledTimes(FINISH_ATTEMPTS);
  });
});
