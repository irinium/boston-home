import { useTranslation } from 'react-i18next';

import { ThemedText } from '@/components/themed-text';

/** "Met in video": the owner has met another woman in a video call. */
export function MetInVideoBadge({ visible }: { visible: boolean | null | undefined }) {
  const { t } = useTranslation();
  if (!visible) return null;
  return (
    <ThemedText type="smallBold" themeColor="accentText" accessibilityLabel={t('afterMeeting.badgeHint')}>
      ✓ {t('afterMeeting.badge')}
    </ThemedText>
  );
}
