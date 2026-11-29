import { useId, useState } from 'react';

import { isPossibleEvasion, type AccountLink, type LinkEvidence } from '../domain/accountLink';
import type { ModerationErrorCode } from '../domain/errors';
import type { PhotoRef } from '../domain/photo';
import type { Translate } from '../i18n/i18n';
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

function describe(evidence: LinkEvidence, t: Translate): string {
  switch (evidence.kind) {
    case 'same_photo':
      return t('moderation.links.evidence.same_photo', { distance: evidence.distance });
    case 'same_listing_text':
      return t('moderation.links.evidence.same_listing_text', { length: evidence.length });
    case 'same_device':
      return t('moderation.links.evidence.same_device');
  }
}

interface Props {
  readonly link: AccountLink;
  readonly onOpenAccount: (userId: string) => void;
  readonly onDecided: () => void;
}

export function LinkCard({ link, onOpenAccount, onDecided }: Props) {
  const { links, t, formatDate } = useApp();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ModerationErrorCode | null>(null);
  const { evidence } = link;
  const name = (displayName: string | null) => displayName ?? t('moderation.account.noName');
  /** Photo paths start with the uploader's id. */
  const ownerName = (photo: PhotoRef) =>
    name(link.accounts.find((account) => photo.path.startsWith(`${account.id}/`))?.displayName ?? null);

  const decide = async (samePerson: boolean) => {
    setBusy(true);
    const result = samePerson ? await links.confirm(link.id, reason) : await links.dismiss(link.id, reason);
    setBusy(false);
    if (result.ok) {
      setError(null);
      onDecided();
    } else {
      setError(result.error);
    }
  };

  return (
    <article className={isPossibleEvasion(link) ? 'card report serious' : 'card report'}>
      <header>
        <strong>{t(`moderation.links.kinds.${evidence.kind}`)}</strong>
        {isPossibleEvasion(link) ? <span className="badge danger">{t('moderation.links.evasion')}</span> : null}
        {link.occurrences > 1 ? <span className="badge">{t('moderation.links.occurrences', { count: link.occurrences })}</span> : null}
        <span className="muted">{t('moderation.links.since', { date: formatDate(link.createdAt) })}</span>
      </header>
      <p>{describe(evidence, t)}</p>
      {evidence.kind === 'same_photo' ? (
        <div className="photos">
          {[evidence.photo, evidence.otherPhoto].map((photo) => (
            <Photo key={`${photo.bucket}/${photo.path}`} photo={photo} label={t('moderation.links.photoOf', { name: ownerName(photo) })} />
          ))}
        </div>
      ) : null}
      <ul className="linked-accounts">
        {link.accounts.map((account) => (
          <li key={account.id}>
            <button type="button" className="secondary" onClick={() => onOpenAccount(account.id)}>
              {t('moderation.links.account', { name: name(account.displayName), date: formatDate(account.createdAt) })}
            </button>
            {account.isSuspended ? <span className="badge danger">{t('moderation.queue.suspended')}</span> : null}
          </li>
        ))}
      </ul>
      <footer>
        <label htmlFor={reasonId} className="sr-only">{t('moderation.links.reason')}</label>
        <input id={reasonId} placeholder={t('moderation.links.reason')} value={reason} maxLength={500}
          onChange={(e) => setReason(e.target.value)} />
        <button type="button" className="danger" disabled={busy} onClick={() => void decide(true)}>
          {t('moderation.links.confirm')}
        </button>
        <button type="button" disabled={busy} onClick={() => void decide(false)}>{t('moderation.links.dismiss')}</button>
      </footer>
      <ErrorText code={error} />
    </article>
  );
}
