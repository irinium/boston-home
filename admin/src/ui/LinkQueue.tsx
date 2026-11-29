import { useCallback, useState } from 'react';

import type { SignalCursor } from '../application/ports';
import { AccountPanel } from './AccountPanel';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';
import { LinkCard } from './LinkCard';
import { usePagedList } from './usePagedList';

export function LinkQueue() {
  const { links, t } = useApp();
  const [accountId, setAccountId] = useState<string | null>(null);
  const load = useCallback((cursor: SignalCursor | null) => links.loadQueue(cursor), [links]);
  const queue = usePagedList(load);

  return (
    <section aria-labelledby="links-heading">
      <h2 id="links-heading">{t('moderation.links.heading')}</h2>
      <p className="hint">{t('moderation.links.hint')}</p>
      <ErrorText code={queue.error} />
      <div className="columns">
        <div className="list">
          {!queue.loading && queue.rows.length === 0 && !queue.error ? <p>{t('moderation.links.empty')}</p> : null}
          {queue.rows.map((link) => (
            <LinkCard key={link.id} link={link} onOpenAccount={setAccountId} onDecided={queue.reload} />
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
