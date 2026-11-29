// Moderator alerts: an email to every moderator when a serious report arrives, and a reminder when
// it is still open 18 hours later. The text carries no member data: it only says that a serious
// report is waiting, since when and by when to respond, and links the admin panel. Staff emails
// are written in Ukrainian with English below.
import type { OutgoingEmail } from './emails.ts';

export type ModeratorAlertKind = 'new_report' | 'overdue_report';

/** A row from public.claim_moderator_alerts. */
export type ModeratorAlert = {
  id: number;
  kind: ModeratorAlertKind;
  report_created_at: string;
  respond_by: string;
  recipients: string[];
};

export type ModeratorAlertPorts = {
  claim: (limit: number) => Promise<ModeratorAlert[]>;
  finish: (sent: number[], retry: number[]) => Promise<void>;
  send: (email: OutgoingEmail) => Promise<void>;
  /** The admin panel's address, shown in the email. */
  panelUrl: string;
  log: (message: string, detail?: unknown) => void;
};

export const FINISH_ATTEMPTS = 3;

const SUBJECTS: Record<ModeratorAlertKind, string> = {
  new_report: 'Нова серйозна скарга / New serious report',
  overdue_report: 'Скарга чекає понад 18 годин / Report waiting over 18 hours',
};

/** "28.11.2026 21:05 UTC": the same for every moderator, whatever their time zone. */
export function utcStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/** The email for one recipient. */
export function renderModeratorAlert(alert: ModeratorAlert, to: string, panelUrl: string): OutgoingEmail {
  const since = utcStamp(alert.report_created_at);
  const by = utcStamp(alert.respond_by);
  const panel = panelUrl ? `\n\n${panelUrl}` : '';
  const uk =
    alert.kind === 'new_report'
      ? `У черзі модерації нова серйозна скарга (з ${since}). Відповісти потрібно до ${by}.`
      : `Серйозна скарга чекає в черзі модерації з ${since}. Термін відповіді: ${by}.`;
  const en =
    alert.kind === 'new_report'
      ? `A new serious report is in the moderation queue (since ${since}). Respond by ${by}.`
      : `A serious report has been waiting in the moderation queue since ${since}. Respond by ${by}.`;
  return { to, subject: SUBJECTS[alert.kind], text: `${uk}\n\n${en}${panel}` };
}

/**
 * Sends each claimed alert to every recipient. An alert counts as sent only when every recipient got
 * it; otherwise it is retried (a retry may reach someone twice, which is better than no one).
 */
export async function sendModeratorAlerts(ports: ModeratorAlertPorts, limit = 20): Promise<{ sent: number; retry: number }> {
  const alerts = await ports.claim(limit);
  const sent: number[] = [];
  const retry: number[] = [];
  for (const alert of alerts) {
    try {
      if (alert.recipients.length === 0) throw new Error('no recipients');
      for (const to of alert.recipients) await ports.send(renderModeratorAlert(alert, to, ports.panelUrl));
      sent.push(alert.id);
    } catch (error) {
      ports.log('moderator alert failed', { id: alert.id, kind: alert.kind, error: String(error) });
      retry.push(alert.id);
    }
  }
  if (alerts.length > 0) await finishWithRetry(ports, sent, retry);
  return { sent: sent.length, retry: retry.length };
}

// The emails are already out: losing the outcome would send them again after the lock ends.
async function finishWithRetry(ports: ModeratorAlertPorts, sent: number[], retry: number[]) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ports.finish(sent, retry);
    } catch (error) {
      if (attempt >= FINISH_ATTEMPTS) throw error;
      ports.log('finish_moderator_alerts failed, retrying', String(error));
    }
  }
}
