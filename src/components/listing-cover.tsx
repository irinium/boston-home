import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useColorScheme, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Stands in for a listing's photos where they are not shown (guests, members without a profile
 * photo, listings without photos): the swallows on teal, and how many photos wait behind it.
 */
export function ListingCover({ photoCount, height = 112 }: { photoCount: number; height?: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  return (
    <View
      testID="listing-cover"
      style={{ height, borderRadius: Radius.medium, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Image
        source={dark ? require('../../assets/images/logo-mark-light.png') : require('../../assets/images/logo-mark.png')}
        style={{ width: 56, height: 56, opacity: 0.85 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      {photoCount > 0 && (
        <View
          accessible
          accessibilityLabel={t('cover.photos', { count: photoCount })}
          style={{
            position: 'absolute',
            right: Spacing.two,
            bottom: Spacing.two,
            backgroundColor: theme.backgroundElement,
            borderRadius: Radius.pill,
            paddingHorizontal: 10,
            paddingVertical: 2,
          }}>
          <ThemedText type="smallBold">📷 {photoCount}</ThemedText>
        </View>
      )}
    </View>
  );
}
