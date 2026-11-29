import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';

import type { SignInStep } from '../application/authService';
import type { AdminSession } from '../application/ports';
import { createTranslator, otherLanguage, type Language } from '../i18n/i18n';
import { AnalyticsView } from './AnalyticsView';
import { AppContext, type AppContextValue, type Services } from './AppContext';
import { AuditLog } from './AuditLog';
import { LinkQueue } from './LinkQueue';
import { PhotoQueue } from './PhotoQueue';
import { ReportQueue } from './ReportQueue';
import { SignalQueue } from './SignalQueue';
import { SignIn } from './SignIn';
import { useIdleTimeout } from './useIdleTimeout';

/** Moderators are signed out after this long without touching the panel. */
export const IDLE_SIGN_OUT_MS = 30 * 60 * 1000;

type View = 'queue' | 'photos' | 'signals' | 'links' | 'stats' | 'log';

const VIEWS: Record<View, ComponentType> = {
  queue: ReportQueue,
  photos: PhotoQueue,
  signals: SignalQueue,
  links: LinkQueue,
  stats: AnalyticsView,
  log: AuditLog,
};
type MfaStep = Exclude<SignInStep, { kind: 'ready' }>;
type SessionState =
  | { readonly status: 'restoring' }
  | { readonly status: 'signed_out'; readonly pending: MfaStep | null; readonly idle: boolean }
  | { readonly status: 'signed_in'; readonly session: AdminSession };

interface Props {
  readonly services: Services;
  readonly initialLanguage: Language;
}

export function App({ services, initialLanguage }: Props) {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [state, setState] = useState<SessionState>({ status: 'restoring' });
  const [view, setView] = useState<View>('queue');
  const CurrentView = VIEWS[view];

  useEffect(() => {
    let active = true;
    void services.auth.restore().then((step) => {
      if (!active) return;
      setState(step?.kind === 'ready'
        ? { status: 'signed_in', session: step.session }
        : { status: 'signed_out', pending: step, idle: false });
    });
    return () => {
      active = false;
    };
  }, [services.auth]);

  const signOut = useCallback(async (idle: boolean) => {
    await services.auth.signOut();
    setState({ status: 'signed_out', pending: null, idle });
  }, [services.auth]);

  const onIdle = useCallback(() => void signOut(true), [signOut]);
  useIdleTimeout(IDLE_SIGN_OUT_MS, state.status === 'signed_in', onIdle);

  const toggleLanguage = useCallback(() => setLanguage(otherLanguage), []);
  const context = useMemo<AppContextValue>(() => {
    const dateFormat = new Intl.DateTimeFormat(language === 'uk' ? 'uk-UA' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return {
      ...services,
      language,
      toggleLanguage,
      t: createTranslator(language),
      formatDate: (date) => dateFormat.format(date),
    };
  }, [services, language, toggleLanguage]);

  const { t } = context;

  return (
    <AppContext.Provider value={context}>
      <header className="topbar">
        <span className="brand">{t('moderation.title')}</span>
        {state.status === 'signed_in' ? (
          <nav>
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(`moderation.nav.${v}`)}</button>
            ))}
            <button type="button" className="link" onClick={() => void signOut(false)}>{t('moderation.signIn.signOut')}</button>
          </nav>
        ) : null}
        <button type="button" className="link" onClick={toggleLanguage}>{t('moderation.language')}</button>
      </header>
      {state.status === 'signed_in' ? (
        <main><CurrentView /></main>
      ) : null}
      {state.status === 'signed_out' ? (
        <SignIn
          initialStep={state.pending}
          notice={state.idle ? t('moderation.signIn.idleSignedOut') : null}
          onSignedIn={(session) => setState({ status: 'signed_in', session })}
        />
      ) : null}
    </AppContext.Provider>
  );
}
