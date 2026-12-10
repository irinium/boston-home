import { useId, useState, type FormEvent } from 'react';

import type { ModerationErrorCode } from '../domain/errors';
import { GROUNDS, STATEMENT_MAX_LENGTH } from '../domain/memberNotice';
import type { Result } from '../domain/result';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';

interface Props {
  readonly submitLabel: string;
  readonly hint?: string;
  readonly danger?: boolean;
  /** Also ask for the rule and the facts the member is told (suspending, hiding). */
  readonly withNotice?: boolean;
  readonly onSubmit: (reason: string, ground: string, statement: string) => Promise<Result<void, ModerationErrorCode>>;
  readonly onDone: () => void;
}

/** A required-reason form for one moderation action. The use case validates the text. */
export function ReasonForm({ submitLabel, hint, danger = false, withNotice = false, onSubmit, onDone }: Props) {
  const { t } = useApp();
  const id = useId();
  const [reason, setReason] = useState('');
  const [ground, setGround] = useState('');
  const [statement, setStatement] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ModerationErrorCode | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await onSubmit(reason, ground, statement);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setReason('');
    setGround('');
    setStatement('');
    onDone();
  };

  return (
    <form onSubmit={submit} className="reason-form" aria-label={submitLabel}>
      <label htmlFor={id}>{t('moderation.account.reason')}</label>
      <textarea id={id} value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} />
      {withNotice ? (
        <>
          <label htmlFor={`${id}-ground`}>{t('moderation.account.ground')}</label>
          <select id={`${id}-ground`} value={ground} onChange={(e) => setGround(e.target.value)}>
            <option value="">{t('moderation.account.chooseGround')}</option>
            {GROUNDS.map((g) => <option key={g} value={g}>{t(`moderation.grounds.${g}`)}</option>)}
          </select>
          <label htmlFor={`${id}-statement`}>{t('moderation.account.statement')}</label>
          <textarea id={`${id}-statement`} value={statement} maxLength={STATEMENT_MAX_LENGTH} rows={3}
            onChange={(e) => setStatement(e.target.value)} />
          <p className="hint">{t('moderation.account.statementHint')}</p>
        </>
      ) : null}
      {hint ? <p className="hint">{hint}</p> : null}
      <button type="submit" className={danger ? 'danger' : undefined} disabled={busy}>{submitLabel}</button>
      <ErrorText code={error} />
    </form>
  );
}
