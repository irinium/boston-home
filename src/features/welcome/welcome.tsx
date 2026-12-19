// Welcome screen for guests (T65, docs/design-system.md): what the service is and how it works,
// before the listings. Three step cards, each with a photo, to swipe or pick with the dots.
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, useColorScheme, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { LanguagePicker } from '@/features/language';
import { useTheme } from '@/hooks/use-theme';

const STEPS = ['listing', 'request', 'meeting'] as const;
// Photos stored in assets/images and bundled into the app; nothing is loaded from the internet.
const PHOTOS = {
  listing: require('../../../assets/images/welcome-listing.jpg'),
  request: require('../../../assets/images/welcome-request.jpg'),
  meeting: require('../../../assets/images/welcome-meeting.jpg'),
} as const;
const PHOTO_HEIGHT = 180;
const GAP = Spacing.two;

export function Welcome({ onBrowse }: { onBrowse: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const scheme = useColorScheme();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width, MaxContentWidth) - Spacing.three * 2;
  const [step, setStep] = useState(0);
  const cards = useRef<ComponentRef<typeof ScrollView>>(null);

  const show = (index: number) => {
    setStep(index);
    cards.current?.scrollTo({ x: index * (cardWidth + GAP), animated: true });
  };
  // Each card has its own colour, so the three read as a sequence.
  const colours = [
    { background: theme.accent, text: theme.onAccent },
    { background: theme.accentSoft, text: theme.text },
    { background: theme.backgroundElement, text: theme.text },
  ];

  return (
    <Screen style={{ padding: 0 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ padding: Spacing.three, paddingTop: Spacing.six, gap: Spacing.four }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <Image
            source={scheme === 'dark' ? require('../../../assets/images/logo-mark-light.png') : require('../../../assets/images/logo-mark.png')}
            style={{ width: 40, height: 40 }}
            accessibilityLabel={t('welcome.logo')}
          />
          <ThemedText type="cardTitle" style={{ flex: 1 }}>
            boston home
          </ThemedText>
        </View>
        {/* A guest has no account screen yet, so the language choice sits here too (B53). */}
        <LanguagePicker variant="inline" />
        <ThemedText type="title" accessibilityRole="header">
          {t('welcome.headline')}
        </ThemedText>
        <ThemedText themeColor="textSecondary">{t('welcome.intro')}</ThemedText>

        <View style={{ gap: Spacing.three }} accessibilityLabel={t('welcome.stepsLabel')}>
          <ScrollView
            ref={cards}
            testID="welcome-steps"
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={cardWidth + GAP}
            decelerationRate="fast"
            contentContainerStyle={{ gap: GAP }}
            onMomentumScrollEnd={(e) => setStep(Math.round(e.nativeEvent.contentOffset.x / (cardWidth + GAP)))}>
            {STEPS.map((key, i) => (
              <View
                key={key}
                testID={`welcome-step-${key}`}
                style={{
                  width: cardWidth,
                  borderRadius: Radius.medium,
                  borderWidth: 1,
                  borderColor: i === 1 ? theme.border : colours[i]!.background,
                  backgroundColor: colours[i]!.background,
                  overflow: 'hidden',
                }}>
                <Image
                  testID={`welcome-photo-${key}`}
                  source={PHOTOS[key]}
                  contentFit="cover"
                  style={{ width: '100%', height: PHOTO_HEIGHT }}
                  accessible={false}
                />
                <View style={{ gap: Spacing.one, padding: Spacing.four }}>
                  <ThemedText type="heading" style={{ color: colours[i]!.text }}>
                    {t(`welcome.steps.${key}.title`)}
                  </ThemedText>
                  <ThemedText style={{ color: colours[i]!.text }}>{t(`welcome.steps.${key}.text`)}</ThemedText>
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
            {STEPS.map((key, i) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={t('welcome.step', { n: i + 1 })}
                accessibilityState={{ selected: step === i }}
                onPress={() => show(i)}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <View
                  style={{
                    width: step === i ? 24 : 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: step === i ? theme.accent : theme.border,
                  }}
                />
              </Pressable>
            ))}
          </View>
        </View>

        <View style={{ gap: Spacing.two }}>
          <Button label={t('welcome.browse')} onPress={onBrowse} />
          <Button variant="secondary" label={t('welcome.signIn')} onPress={() => router.push('/sign-in')} />
        </View>
      </ScrollView>
    </Screen>
  );
}
