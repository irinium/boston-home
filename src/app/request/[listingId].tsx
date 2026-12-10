import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ThemedText } from '@/components/themed-text';
import { Button, Field, Screen } from '@/components/ui';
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
] as const;

export default function RequestScreen() {
  const { listingId } = useLocalSearchParams<{ listingId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { account, refreshAccount } = useAuth();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const hasContact = containsContactInfo(message);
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
    try {
      await sendRequest(listingId, message);
      await refreshAccount();
      setStatus(t('request.sent'));
      setTimeout(() => router.back(), 1500);
    } catch (e) {
      const code = errorCode(e);
      if (code === 'contact_info_not_allowed') {
        void recordBlockedMessage(message);
      }
      // She has a photo that waits for a moderator: say that, not "add a photo" (B48).
      const shown = code === 'verification_required' && account?.photo_status === 'pending' ? 'photo_pending' : code;
      setStatus(
        shown === 'photo_pending' || (shown && (KNOWN_ERRORS as readonly string[]).includes(shown))
          ? t(`request.errors.${shown as (typeof KNOWN_ERRORS)[number] | 'photo_pending'}`)
          : t('common.error'),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen>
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
      <Button label={t('listing.sendRequest')} onPress={onSend} disabled={sending} />
      {status && <ThemedText>{status}</ThemedText>}
    </Screen>
  );
}
