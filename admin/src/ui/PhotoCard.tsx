import { useId, useState } from 'react';

import type { ModerationErrorCode } from '../domain/errors';
import { similarity, type PhotoRef, type QueuedPhoto } from '../domain/photo';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';
import { useSignedUrl } from './useSignedUrl';

function Photo({ photo, label }: { readonly photo: PhotoRef; readonly label: string }) {
  const url = useSignedUrl(photo);
  return (
    <figure className="photo">
      {url ? <img src={url} alt={label} referrerPolicy="no-referrer" /> : <div className="photo-placeholder" aria-label={label} />}
      <figcaption>{label}</figcaption>
    </figure>
  );
}

interface Props {
  readonly photo: QueuedPhoto;
  readonly onOpenAccount: (userId: string) => void;
  readonly onDecided: () => void;
}

export function PhotoCard({ photo, onOpenAccount, onDecided }: Props) {
  const { photos, t, formatDate } = useApp();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ModerationErrorCode | null>(null);
  const owner = photo.ownerDisplayName ?? t('moderation.account.noName');
  const { duplicate } = photo;

  const decide = async (approve: boolean) => {
    setBusy(true);
    const result = approve ? await photos.approve(photo.id, reason) : await photos.reject(photo.id, reason);
    setBusy(false);
    if (result.ok) {
      setError(null);
      onDecided();
    } else {
      setError(result.error);
    }
  };

  return (
    <article className={duplicate ? 'card report serious' : 'card report'}>
      <header>
        <strong>{t(photo.bucket === 'profile-photos' ? 'moderation.photos.profilePhoto' : 'moderation.photos.listingPhoto')}</strong>
        {duplicate ? (
          <span className="badge danger">{t(`moderation.photos.similarity.${similarity(duplicate.distance)}`)}</span>
        ) : null}
        {photo.hashFailed ? <span className="badge">{t('moderation.photos.unreadable')}</span> : null}
        {!photo.hashed && !photo.hashFailed ? <span className="badge">{t('moderation.photos.checking')}</span> : null}
        <span className="muted">{t('moderation.queue.reportedAt', { date: formatDate(photo.createdAt) })}</span>
      </header>
      <div className="photos">
        <Photo photo={photo} label={t('moderation.photos.uploadedBy', { name: owner })} />
        {duplicate ? (
          <Photo photo={duplicate} label={t('moderation.photos.matches', {
            name: duplicate.ownerDisplayName ?? t('moderation.account.noName'),
            status: t(`moderation.photos.statuses.${duplicate.status}`),
          })} />
        ) : null}
      </div>
      {photo.ownerIsSuspended ? <p><span className="badge danger">{t('moderation.queue.suspended')}</span></p> : null}
      <footer>
        <label htmlFor={reasonId} className="sr-only">{t('moderation.photos.reason')}</label>
        <input id={reasonId} placeholder={t('moderation.photos.reason')} value={reason} maxLength={500}
          onChange={(e) => setReason(e.target.value)} />
        <button type="button" disabled={busy} onClick={() => void decide(true)}>{t('moderation.photos.approve')}</button>
        <button type="button" className="danger" disabled={busy} onClick={() => void decide(false)}>{t('moderation.photos.reject')}</button>
        <button type="button" className="secondary" onClick={() => onOpenAccount(photo.ownerId)}>{t('moderation.queue.openAccount')}</button>
        {duplicate ? (
          <button type="button" className="secondary" onClick={() => onOpenAccount(duplicate.ownerId)}>
            {t('moderation.photos.openOther')}
          </button>
        ) : null}
      </footer>
      <ErrorText code={error} />
    </article>
  );
}
