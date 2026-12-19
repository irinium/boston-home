import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A read-only pill with a small icon: a fact about a listing. The icon is decoration only. */
export function Tag({ icon, label }: { icon: string; label: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.one,
        backgroundColor: theme.accentSoft,
        borderRadius: Radius.pill,
        paddingVertical: 6,
        paddingHorizontal: 12,
      }}>
      <ThemedText type="small" importantForAccessibility="no" accessibilityElementsHidden>
        {icon}
      </ThemedText>
      <ThemedText type="small">{label}</ThemedText>
    </View>
  );
}
