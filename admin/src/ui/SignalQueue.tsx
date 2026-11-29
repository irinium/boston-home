import { useCallback, useState } from 'react';

import type { SignalCursor } from '../application/ports';
import { AccountPanel } from './AccountPanel';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';
import { SignalCard } from './SignalCard';
import { usePagedList } from './usePagedList';

export function SignalQueue() {
  const { signals, t } = useApp();
  const [accountId, setAccountId] = useState<string | null>(null);
  const load = useCallback((cursor: SignalCursor | null) => signals.loadQueue(cursor), [signals]);
  const queue = usePagedList(load);

  return (
    <section aria-labelledby="signals-heading">
      <h2 id="signals-heading">{t('moderation.signals.heading')}</h2>
      <p className="hint">{t('moderation.signals.hint')}</p>
      <ErrorText code={queue.error} />
      <div className="columns">
        <div className="list">
          {!queue.loading && queue.rows.length === 0 && !queue.error ? <p>{t('moderation.signals.empty')}</p> : null}
          {queue.rows.map((signal) => (
            <SignalCard key={signal.id} signal={signal} onOpenAccount={setAccountId} onDecided={queue.reload} />
          ))}
          {queue.hasMore ? (
            <button type="button" className="secondary" disabled={queue.loading} onClick={queue.loadMore}>
              {t('moderation.queue.loadMore')}
            </button>
          ) : null}
        </div>
        {accountId ? (
          <AccountPanel key={accountId} userId={accountId} onClose={() => setAccountId(null)} onChanged={queue.reload} />
        ) : null}
      </div>
    </section>
  );
}
