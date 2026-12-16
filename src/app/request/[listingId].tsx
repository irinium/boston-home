import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ThemedText } from '@/components/themed-text';
import { Button, Field, FormScroll, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { usePaidMode } from '@/features/credits/use-paid-mode';
import { charactersMissing } from '@/features/request-sender';
import { useRulesGate } from '@/features/rules/use-rules-gate';
import { recordBlockedMessage, sendRequest } from '@/lib/api';
import { containsContactInfo } from '@/lib/contact-filter';
import { errorCode } from '@/lib/format';
import { useAuth } from '@/providers/auth';

const KNOWN_ERRORS = [
  'contact_info_not_allowed',
  'rate_limited',
  'insufficient_credits',
  'request_exists',
  'verification_required',
  'profile_incomplete',
  'listing_unavailable',
  'message_required',
] as const;

export default function RequestScreen() {
  const { listingId } = useLocalSearchParams<{ listingId: string }>();
  const { t } = useTranslation();
  const paid = usePaidMode();
  const router = useRouter();
  const { refreshAccount } = useAuth();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);
  const hasContact = containsContactInfo(message);
  const missing = charactersMissing(message);
  const rulesGate = useRulesGate();

  const onSend = async () => {
    if (hasContact) {
      setStatus(t('request.errors.contact_info_not_allowed'));
      void recordBlockedMessage(message);
      return;
    }
    if (!(await rulesGate.ensure())) return;
    setSending(true);
    setStatus(null);
    setNeedsProfile(false);
    try {
      await sendRequest(listingId, message);
      await refreshAccount();
      setStatus(t(paid ? 'request.sent' : 'request.sentFree'));
      setTimeout(() => router.back(), 1500);
    } catch (e) {
      const code = errorCode(e);
      // The server asks for a profile photo first: offer the way there instead of a dead end.
      setNeedsProfile(code === 'verification_required' || code === 'profile_incomplete');
      if (code === 'contact_info_not_allowed') {
        void recordBlockedMessage(message);
      }
      setStatus(
        code && (KNOWN_ERRORS as readonly string[]).includes(code)
          ? t(`request.errors.${code as (typeof KNOWN_ERRORS)[number]}`)
          : t('common.error'),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen style={{ padding: 0 }}>
      <FormScroll contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        <Field
          label={t('request.title')}
          placeholder={t('request.placeholder')}
          value={message}
          onChangeText={setMessage}
          maxLength={300}
          multiline
        />
        <ThemedText type="small" themeColor={hasContact ? 'danger' : 'textSecondary'}>
          {hasContact ? t('request.errors.contact_info_not_allowed') : t('request.contactWarning')}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('requestSender.hint')}
        </ThemedText>
        {missing > 0 && message.length > 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            {t('requestSender.missing', { count: missing })}
          </ThemedText>
        )}
        <Button label={t('listing.sendRequest')} onPress={onSend} disabled={sending || missing > 0} />
        {status && <ThemedText>{status}</ThemedText>}
        {needsProfile && <Button label={t('request.openProfile')} variant="secondary" onPress={() => router.push('/account')} />}
      </FormScroll>
    </Screen>
  );
}
