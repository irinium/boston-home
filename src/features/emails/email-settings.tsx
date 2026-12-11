import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { usePaidMode } from '@/features/credits/use-paid-mode';

import { myEmailSettings, saveEmailSettings } from './api';

/** The one optional email: new requests. Account emails (receipts, deletion, suspension) always go out. */
export function EmailSettings() {
  const { t } = useTranslation();
  const paid = usePaidMode();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    myEmailSettings()
      .then((s) => active && setEnabled(s.requestEmails))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const change = async (next: boolean) => {
    const previous = enabled;
    setEnabled(next);
    setFailed(false);
    try {
      await saveEmailSettings({ requestEmails: next });
    } catch {
      setEnabled(previous);
      setFailed(true);
    }
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two }}>
        <ThemedText type="smallBold" style={{ flex: 1 }}>
          {t('emails.requests')}
        </ThemedText>
        <Switch
          accessibilityLabel={t('emails.requests')}
          value={enabled ?? false}
          disabled={enabled === null}
          onValueChange={change}
        />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {failed ? t('emails.error') : t(paid ? 'emails.hint' : 'emails.hintFree')}
      </ThemedText>
    </Card>
  );
}
