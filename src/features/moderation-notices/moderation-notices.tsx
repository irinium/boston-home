import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { supportEmail } from '@/features/support';

import { myModerationNotices, type ModerationNotice } from './api';

/**
 * Account screen: the statement of reasons for each restriction (DSA art. 17). What was
 * restricted and how far, the rule, the facts, whether it was automatic, and how to contest it.
 * Shows nothing when she has no notices or they cannot be loaded.
 */
export function ModerationNotices() {
  const [notices, setNotices] = useState<ModerationNotice[]>([]);

  useEffect(() => {
    let active = true;
    myModerationNotices()
      .then((rows) => active && setNotices(rows))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return notices.map((n) => <Notice key={n.id} notice={n} />);
}

function Notice({ notice }: { notice: ModerationNotice }) {
  const { t, i18n } = useTranslation();
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language);
  const email = supportEmail();
  const rule = i18n.exists(`moderationNotices.grounds.${notice.ground}`)
    ? t(`moderationNotices.grounds.${notice.ground}`)
    : t('moderationNotices.grounds.other');
  const lifted = notice.liftedAt !== null;

  return (
    <Card accessibilityLabel={t(`moderationNotices.restriction.${notice.restriction}`)}>
      <ThemedText type="smallBold" themeColor={lifted ? 'textSecondary' : 'danger'}>
        {t(`moderationNotices.restriction.${notice.restriction}`)}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {lifted
          ? `${t('moderationNotices.decided', { date: date(notice.createdAt) })} · ${t('moderationNotices.lifted', { date: date(notice.liftedAt as string) })}`
          : t('moderationNotices.decided', { date: date(notice.createdAt) })}
      </ThemedText>
      {lifted ? null : <ThemedText type="small">{t(`moderationNotices.scope.${notice.restriction}`)}</ThemedText>}
      <ThemedText type="small">{t('moderationNotices.ground', { rule })}</ThemedText>
      {notice.statement ? <ThemedText type="small">{t('moderationNotices.facts', { statement: notice.statement })}</ThemedText> : null}
      <ThemedText type="small" themeColor="textSecondary">
        {t(notice.automated ? 'moderationNotices.automated' : 'moderationNotices.manual')}
      </ThemedText>
      {notice.automated && notice.reviewedAt ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('moderationNotices.reviewed', { date: date(notice.reviewedAt) })}
        </ThemedText>
      ) : null}
      {lifted ? null : (
        <ThemedText type="small" themeColor="textSecondary">
          {email ? t('moderationNotices.appeal', { email }) : t('moderationNotices.appealNoEmail')}
        </ThemedText>
      )}
    </Card>
  );
}
