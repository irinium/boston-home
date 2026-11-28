import { useCallback, useState } from 'react';

import type { QueueCursor } from '../application/ports';
import { AccountPanel } from './AccountPanel';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';
import { PhotoCard } from './PhotoCard';
import { usePagedList } from './usePagedList';

export function PhotoQueue() {
  const { photos, t } = useApp();
  const [accountId, setAccountId] = useState<string | null>(null);
  const load = useCallback((cursor: QueueCursor | null) => photos.loadQueue(cursor), [photos]);
  const queue = usePagedList(load);

  return (
    <section aria-labelledby="photos-heading">
      <h2 id="photos-heading">{t('moderation.photos.heading')}</h2>
      <p className="hint">{t('moderation.photos.hint')}</p>
      <ErrorText code={queue.error} />
      <div className="columns">
        <div className="list">
          {!queue.loading && queue.rows.length === 0 && !queue.error ? <p>{t('moderation.photos.empty')}</p> : null}
          {queue.rows.map((photo) => (
            <PhotoCard key={photo.id} photo={photo} onOpenAccount={setAccountId} onDecided={queue.reload} />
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
