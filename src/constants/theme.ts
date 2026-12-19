/**
 * Design system "Editorial" (T65, docs/design-system.md): warm white paper, near-black ink, a teal
 * accent (T67), Literata headings over Inter text, large photos and rounded pills. Teal is light:
 * text on it is ink (`onAccent`), and teal text on paper uses the darker `accentText`.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#1B1B1B',
    textSecondary: '#5D564F',
    background: '#F7F5F2',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F0ECE6',
    accent: '#0ABAB5',
    onAccent: '#1B1B1B',
    accentText: '#007571',
    accentSoft: '#D5F2F0',
    sage: '#4F6F5A',
    border: '#E4DED6',
    danger: '#B3261E',
  },
  dark: {
    text: '#F4F1EC',
    textSecondary: '#B9B3AC',
    background: '#151413',
    backgroundElement: '#211F1D',
    backgroundSelected: '#2E2B28',
    accent: '#3FD0CA',
    onAccent: '#151413',
    accentText: '#3FD0CA',
    accentSoft: '#133B39',
    sage: '#9CC0A6',
    border: '#35312D',
    danger: '#F2B8B5',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Loaded in the root layout from @expo-google-fonts; the same names on iOS, Android and web. */
export const FontFaces = {
  display: 'Literata_600SemiBold',
  displayMedium: 'Literata_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
} as const;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** `pill` for buttons and chips; `medium` for cards and photos. */
export const Radius = { small: 10, medium: 14, large: 24, pill: 999 } as const;

export const MaxContentWidth = 800;
