import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView } from 'react-native';

import { SingleChoice } from '@/components/choices';
import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { hasText, minutes, useMeetingRules } from '@/features/meeting-rules';
import { useRulesGate } from '@/features/rules/use-rules-gate';
import { meetings as meetingTexts } from '@/i18n/meetings';
import { bookableStarts, bookMeeting, meetingPrice } from '@/lib/api';
import { errorCode } from '@/lib/format';
import { useAuth } from '@/providers/auth';

export default function BookMeetingScreen() {
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [starts, setStarts] = useState<Date[] | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // null while loading; 'failed' when it could not be read. Booking waits for a known price,
  // because an unknown price must never book a paid meeting without asking.
  const [price, setPrice] = useState<number | 'failed' | null>(null);
  const [priceAttempt, setPriceAttempt] = useState(0);
  const { refreshAccount } = useAuth();
  const rulesGate = useRulesGate();
  const rules = useMeetingRules();

  useEffect(() => {
    let active = true;
    bookableStarts(requestId)
      .then((next) => active && setStarts(next))
      .catch(() => active && setStarts([]));
    return () => {
      active = false;
    };
  }, [requestId]);

  useEffect(() => {
    let active = true;
    meetingPrice(requestId)
      .then((next) => active && setPrice(next))
      .catch(() => active && setPrice('failed'));
    return () => {
      active = false;
    };
  }, [requestId, priceAttempt]);
  const retryPrice = () => {
    setPrice(null);
    setPriceAttempt((n) => n + 1);
  };
  const known = typeof price === 'number';
  const paid = known && price > 0;

  const submit = async () => {
    if (!starts || choice === null || typeof price !== 'number') return;
    if (!(await rulesGate.ensure())) return;
    setBusy(true);
    setStatus(null);
    try {
      await bookMeeting(requestId, starts[Number(choice)], price);
      if (paid) await refreshAccount();
      setStatus(t('meetings.booked'));
      router.back();
    } catch (e) {
      const code = errorCode(e);
      // The price changed since she saw it: read it again, so the next tap shows it and asks.
      if (code === 'price_changed') retryPrice();
      // The codes come from book_meeting (meeting_rules().booking_errors); too_soon names the notice.
      setStatus(
        hasText(meetingTexts.en.errors, code) && (code !== 'too_soon' || rules)
          ? t(`meetings.errors.${code}`, { minutes: rules ? minutes(rules.bookingNoticeMs) : '' })
          : t('common.error'),
      );
    } finally {
      setBusy(false);
    }
  };

  /** A repeat meeting costs a credit: say so and ask first. */
  const book = () =>
    paid
      ? Alert.alert(t('meetings.priceConfirm'), '', [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('meetings.book'), onPress: submit },
        ])
      : submit();

  if (starts === null) {
    return (
      <Screen>
        <ThemedText>{t('common.loading')}</ThemedText>
      </Screen>
    );
  }

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        {starts.length === 0 ? (
          <ThemedText themeColor="textSecondary">{t('meetings.noSlots')}</ThemedText>
        ) : (
          <>
            <SingleChoice
              label={t('meetings.pick')}
              options={starts.map((_, i) => String(i))}
              value={choice}
              onChange={setChoice}
              labelFor={(i) =>
                starts[Number(i)].toLocaleString(i18n.language, {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              }
            />
            {rules && (
              <ThemedText type="small" themeColor="textSecondary">
                {t('meetings.reserves', { minutes: minutes(rules.reservedMs) })}
              </ThemedText>
            )}
            {price === null && <ThemedText themeColor="textSecondary">{t('meetings.priceLoading')}</ThemedText>}
            {price === 'failed' && (
              <>
                <ThemedText>{t('meetings.priceError')}</ThemedText>
                <Button label={t('common.retry')} onPress={retryPrice} />
              </>
            )}
            {paid && <ThemedText themeColor="textSecondary">{t('meetings.price')}</ThemedText>}
            <Button label={t('meetings.book')} onPress={book} disabled={busy || choice === null || !known} />
          </>
        )}
        {status && <ThemedText>{status}</ThemedText>}
      </ScrollView>
    </Screen>
  );
}
