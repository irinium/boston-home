import { useState, type FormEvent } from 'react';

import type { SignInStep } from '../application/authService';
import type { AdminSession } from '../application/ports';
import type { ModerationErrorCode } from '../domain/errors';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';

type MfaStep = Exclude<SignInStep, { kind: 'ready' }>;

interface Props {
  readonly onSignedIn: (session: AdminSession) => void;
  /** A restored session that still needs the second factor. */
  readonly initialStep?: MfaStep | null;
  readonly notice?: string | null;
}

export function SignIn({ onSignedIn, initialStep = null, notice = null }: Props) {
  const { auth, t } = useApp();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [mfa, setMfa] = useState<MfaStep | null>(initialStep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ModerationErrorCode | null>(null);

  const run = async <T,>(action: () => Promise<{ ok: true; value: T } | { ok: false; error: ModerationErrorCode }>,
    onOk: (value: T) => void) => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (result.ok) {
      setError(null);
      onOk(result.value);
      return;
    }
    // The account was signed out (not a moderator): start again from the email.
    if (result.error === 'not_admin') {
      setSentTo(null);
      setMfa(null);
      setCode('');
    }
    setError(result.error);
  };

  const resetToEmail = () => {
    setSentTo(null);
    setMfa(null);
    setCode('');
    setError(null);
  };

  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    void run(() => auth.sendCode(email), setSentTo);
  };

  const verifyEmailCode = (event: FormEvent) => {
    event.preventDefault();
    if (!sentTo) return;
    void run(() => auth.verifyCode(sentTo, code), (step) => {
      setCode('');
      if (step.kind === 'ready') onSignedIn(step.session);
      else setMfa(step);
    });
  };

  const verifyTotp = (event: FormEvent) => {
    event.preventDefault();
    if (!mfa) return;
    void run(() => auth.verifyTotp(mfa, code), onSignedIn);
  };

  return (
    <main className="card narrow">
      {notice ? <p role="status">{notice}</p> : null}
      {mfa ? (
        <form onSubmit={verifyTotp} noValidate>
          <h1>{t(mfa.kind === 'mfa_enroll' ? 'moderation.signIn.mfaEnrollHeading' : 'moderation.signIn.mfaChallengeHeading')}</h1>
          {mfa.kind === 'mfa_enroll' ? (
            <>
              <p>{t('moderation.signIn.mfaEnrollHint')}</p>
              <img className="qr" src={mfa.enrollment.qrCode} alt={t('moderation.signIn.mfaQrAlt')} width={200} height={200} />
              <p className="hint">{t('moderation.signIn.mfaSecret', { secret: mfa.enrollment.secret })}</p>
            </>
          ) : null}
          <label>
            {t('moderation.signIn.mfaCode')}
            <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          </label>
          <button type="submit" disabled={busy}>{t('moderation.signIn.mfaVerify')}</button>
        </form>
      ) : sentTo === null ? (
        <form onSubmit={sendCode} noValidate>
          <h1>{t('moderation.signIn.heading')}</h1>
          <label>
            {t('moderation.signIn.email')}
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <button type="submit" disabled={busy}>{t('moderation.signIn.sendCode')}</button>
        </form>
      ) : (
        <form onSubmit={verifyEmailCode} noValidate>
          <h1>{t('moderation.signIn.heading')}</h1>
          <p>{t('moderation.signIn.codeSent', { email: sentTo })}</p>
          <label>
            {t('moderation.signIn.code')}
            <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          </label>
          <button type="submit" disabled={busy}>{t('moderation.signIn.verify')}</button>
          <button type="button" className="link" onClick={resetToEmail}>{t('moderation.signIn.changeEmail')}</button>
        </form>
      )}
      <ErrorText code={error} />
    </main>
  );
}
