import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { blockUser } from '@/lib/api';

import { answerCheckin, pendingCheckins, type CheckinAnswer, type PendingCheckin } from './api';

/**
 * "Is everything OK?" cards for her past meetings, with Report and Block one tap away.
 * Each card disappears once answered (or, for Report, once the report is sent); answering
 * never blocks the action she chose.
 */
export function MeetingCheckins({ me }: { me: string | undefined }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [items, setItems] = useState<PendingCheckin[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!me) return;
      let active = true;
      pendingCheckins()
        .then((next) => active && setItems(next))
        .catch(() => active && setItems([]));
      return () => {
        active = false;
      };
    }, [me]),
  );

  if (!me || items.length === 0) return null;

  const answer = async (item: PendingCheckin, value: CheckinAnswer) => {
    setItems((list) => list.filter((i) => i.meeting_id !== item.meeting_id));
    // If saving the answer fails, the card simply comes back next time.
    await answerCheckin(item.meeting_id, value).catch(() => {});
  };

  // No answer is stored for a report: the card goes away once the report exists (the server
  // checks reports.meeting_id), so going back or a failed send keeps it.
  const report = (item: PendingCheckin) => {
    router.push({
      pathname: '/report',
      params: { reportedId: item.other_id, requestId: item.request_id, meetingId: item.meeting_id },
    });
  };

  const block = (item: PendingCheckin) =>
    Alert.alert(t('afterMeeting.blockConfirm'), '', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('afterMeeting.block'),
        style: 'destructive',
        onPress: async () => {
          try {
            await blockUser(me, item.other_id);
            await answer(item, 'block');
          } catch {
            Alert.alert(t('common.error'));
          }
        },
      },
    ]);

  const when = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' });

  return (
    <>
      {items.map((item) => (
        <Card key={item.meeting_id}>
          <ThemedText type="smallBold">{t('afterMeeting.title')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('afterMeeting.body', { date: when(item.starts_at) })}
          </ThemedText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            <Button label={t('afterMeeting.ok')} onPress={() => answer(item, 'ok')} />
            <Button label={t('afterMeeting.report')} variant="danger" onPress={() => report(item)} />
            <Button label={t('afterMeeting.block')} variant="danger" onPress={() => block(item)} />
          </View>
        </Card>
      ))}
    </>
  );
}
