import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Toggle } from '@/components/choices';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { LegalLinks } from '@/features/legal/components/legal-links';

import type { ConsentNeed } from '../domain/consent';

type Props = { need: ConsentNeed; value: boolean; onChange: (v: boolean) => void; active?: boolean };

/**
 * The unticked art. 9 consent shown in the editor before she publishes. A listing published before
 * the consent existed (`active` without a consent) is hidden from others until she gives it.
 */
export function ConsentToggle({ need, value, onChange, active = false }: Props) {
  const { t } = useTranslation();
  if (need === 'none') return null;
  return (
    <View style={{ gap: Spacing.one }}>
      {need === 'ask' ? (
        <>
          {active && (
            <ThemedText type="small" themeColor="danger">
              {t('consent.hidden')}
            </ThemedText>
          )}
          <Toggle label={t('consent.label')} value={value} onChange={onChange} />
          <ThemedText type="small" themeColor="textSecondary">
            {t('consent.hint')}
          </ThemedText>
          <LegalLinks />
        </>
      ) : (
        <ThemedText type="small" themeColor="danger">
          {t('consent.updateApp')}
        </ThemedText>
      )}
    </View>
  );
}
