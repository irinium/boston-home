import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Field, FormScroll, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { supabaseListingActions } from '@/features/listing-detail/api';
import { report, type ReportReason } from '@/lib/api';
import { useAuth } from '@/providers/auth';

const REASONS: ReportReason[] = ['is_man', 'threat', 'harassment', 'stalking', 'fake', 'inappropriate', 'underage', 'scam', 'other'];

export default function ReportScreen() {
  // From the listing screen only listingId is known; the server finds the owner.
  const params = useLocalSearchParams<{ reportedId?: string; listingId?: string; requestId?: string; meetingId?: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState(false);

  const onSubmit = async () => {
    if (!session || !reason) return;
    try {
      if (!params.reportedId) {
        if (!params.listingId) return;
        await supabaseListingActions.report(params.listingId, reason, details);
        router.dismissTo('/');
        return;
      }
      await report({
        me: session.user.id,
        reportedId: params.reportedId,
        reason,
        details,
        listingId: params.listingId,
        requestId: params.requestId,
        meetingId: params.meetingId,
      });
      router.dismissTo('/');
    } catch {
      setError(true);
    }
  };

  return (
    <Screen style={{ padding: 0 }}>
      <FormScroll contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        <ThemedText>{t('report.intro')}</ThemedText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
          {REASONS.map((r) => (
            <Chip key={r} label={t(`report.reasons.${r}`)} selected={reason === r} onPress={() => setReason(r)} />
          ))}
        </View>
        <Field label={t('report.details')} value={details} onChangeText={setDetails} maxLength={1000} multiline />
        <ThemedText type="small" themeColor="textSecondary">{t('report.emergency')}</ThemedText>
        <Button label={t('report.submit')} onPress={onSubmit} disabled={!reason} />
        {error && <ThemedText themeColor="danger">{t('common.error')}</ThemedText>}
      </FormScroll>
    </Screen>
  );
}
