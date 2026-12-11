import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { FontFaces, Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'heading' | 'cardTitle' | 'label' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  return <Text style={[{ color: theme[themeColor ?? 'text'] }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  small: { fontFamily: FontFaces.body, fontSize: 14, lineHeight: 20 },
  smallBold: { fontFamily: FontFaces.bodySemiBold, fontSize: 14, lineHeight: 20 },
  default: { fontFamily: FontFaces.body, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: FontFaces.bodySemiBold, fontSize: 16, lineHeight: 22 },
  title: { fontFamily: FontFaces.displayMedium, fontSize: 36, lineHeight: 42 },
  subtitle: { fontFamily: FontFaces.display, fontSize: 28, lineHeight: 34 },
  heading: { fontFamily: FontFaces.display, fontSize: 24, lineHeight: 30 },
  cardTitle: { fontFamily: FontFaces.display, fontSize: 20, lineHeight: 26 },
  link: { fontFamily: FontFaces.bodySemiBold, lineHeight: 30, fontSize: 14, textDecorationLine: 'underline' },
  linkPrimary: { fontFamily: FontFaces.bodySemiBold, lineHeight: 30, fontSize: 14, textDecorationLine: 'underline' },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
