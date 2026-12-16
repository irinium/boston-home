import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { countryName } from '@/features/countries';
import { useTheme } from '@/hooks/use-theme';

import type { RequestSender } from './api';
import { place } from './domain';

const SIZE = 56;

/** Who sent the request: photo, name, age band and where she lives, so the owner can decide. */
export function SenderCard({ sender, photoUrl }: { sender: RequestSender; photoUrl?: string }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const name = sender.display_name?.trim() || t('requestSender.noName');
  const details = [
    sender.age_band ? t(`options.age.${sender.age_band}`) : null,
    place(sender, (code) => countryName(code, i18n.language)),
  ].filter((d): d is string => !!d);

  return (
    <View testID={`sender-${sender.request_id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      {photoUrl ? (
        <Image
          source={{ uri: photoUrl }}
          contentFit="cover"
          accessibilityLabel={t('requestSender.photo', { name })}
          style={{ width: SIZE, height: SIZE, borderRadius: Radius.medium }}
        />
      ) : (
        <View
          accessibilityLabel={t('requestSender.noPhoto')}
          style={{
            width: SIZE,
            height: SIZE,
            borderRadius: Radius.medium,
            backgroundColor: theme.backgroundElement,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <ThemedText type="heading">{name.charAt(0).toUpperCase()}</ThemedText>
        </View>
      )}
      <View style={{ flex: 1, gap: Spacing.half }}>
        <ThemedText type="smallBold">{name}</ThemedText>
        {details.length > 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            {details.join(' · ')}
          </ThemedText>
        )}
      </View>
    </View>
  );
}
