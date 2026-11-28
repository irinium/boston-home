import { useId, useState } from 'react';

import type { ModerationErrorCode } from '../domain/errors';
import type { BehaviourSignal, SameText, SignalEvidence } from '../domain/signal';
import type { Translate } from '../i18n/i18n';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';

function describe(evidence: SignalEvidence, t: Translate): string {
  switch (evidence.kind) {
    case 'request_burst':
      return t('moderation.signals.evidence.request_burst', { requests: evidence.requests, minutes: evidence.minutes });
    case 'new_account_burst':
      return t('moderation.signals.evidence.new_account_burst', {
        hours: evidence.accountHours, requests: evidence.requests, minutes: evidence.minutes,
      });
    case 'contact_attempt':
      return t('moderation.signals.evidence.contact_attempt', { attempts: evidence.attempts, hours: evidence.hours });
    case 'link_in_text':
      return t(`moderation.signals.evidence.link_in_${evidence.source}`);
    case 'reports':
      return t('moderation.signals.evidence.reports', { reporters: evidence.reporters, days: evidence.days });
  }
}

/** The text the moderator needs to see, if the signal has one. */
function quoted(evidence: SignalEvidence): string | null {
  switch (evidence.kind) {
    case 'contact_attempt':
    case 'link_in_text':
      return evidence.message;
    default:
      return null;
  }
}

function sameText(evidence: SignalEvidence): SameText | null {
  return evidence.kind === 'request_burst' || evidence.kind === 'new_account_burst' ? evidence.sameText : null;
}

interface Props {
  readonly signal: BehaviourSignal;
  readonly onOpenAccount: (userId: string) => void;
  readonly onDecided: () => void;
}

export function SignalCard({ signal, onOpenAccount, onDecided }: Props) {
  const { signals, t, formatDate } = useApp();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ModerationErrorCode | null>(null);
  const { evidence } = signal;
  const message = quoted(evidence);
  const repeated = sameText(evidence);

  const decide = async (confirm: boolean) => {
    setBusy(true);
    const result = confirm ? await signals.confirm(signal.id, reason) : await signals.clear(signal.id, reason);
    setBusy(false);
    if (result.ok) {
      setError(null);
      onDecided();
    } else {
      setError(result.error);
    }
  };

  return (
    <article className="card report">
      <header>
        <strong>{t(`moderation.signals.kinds.${evidence.kind}`)}</strong>
        {signal.occurrences > 1 ? (
          <span className="badge">{t('moderation.signals.occurrences', { count: signal.occurrences })}</span>
        ) : null}
        {signal.isSuspended ? <span className="badge danger">{t('moderation.queue.suspended')}</span> : null}
        <span className="muted">{t('moderation.signals.since', { date: formatDate(signal.createdAt) })}</span>
      </header>
      <p>{signal.displayName ?? t('moderation.account.noName')}</p>
      <p>{describe(evidence, t)}</p>
      {message !== null ? <blockquote>{message}</blockquote> : null}
      {repeated !== null ? (
        <>
          <p className="muted">
            {t('moderation.signals.sameText', { recipients: repeated.recipients, days: repeated.days })}
          </p>
          <blockquote>{repeated.message}</blockquote>
        </>
      ) : null}
      <p className="muted">
        {t('moderation.signals.lastSeen', { date: formatDate(signal.lastSeenAt) })}
        {signal.openReports > 0 ? ` · ${t('moderation.signals.openReports', { count: signal.openReports })}` : ''}
      </p>
      <footer>
        <label htmlFor={reasonId} className="sr-only">{t('moderation.signals.reason')}</label>
        <input id={reasonId} placeholder={t('moderation.signals.reason')} value={reason} maxLength={500}
          onChange={(e) => setReason(e.target.value)} />
        <button type="button" className="danger" disabled={busy} onClick={() => void decide(true)}>
          {t('moderation.signals.confirm')}
        </button>
        <button type="button" disabled={busy} onClick={() => void decide(false)}>{t('moderation.signals.clear')}</button>
        <button type="button" className="secondary" onClick={() => onOpenAccount(signal.userId)}>
          {t('moderation.queue.openAccount')}
        </button>
      </footer>
      <ErrorText code={error} />
    </article>
  );
}
