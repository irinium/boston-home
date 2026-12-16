import type { ComponentRef, Ref } from 'react';
import {
  Platform, Pressable, ScrollView, type ScrollViewProps, StyleSheet, TextInput, type TextInputProps, View, type ViewProps,
} from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { FontFaces, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Screen({ children, style, ...rest }: ViewProps) {
  const theme = useTheme();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={[styles.screen, style]} {...rest}>
        {children}
      </View>
    </SafeAreaView>
  );
}

/** Space kept between the focused field and the keyboard: one button and its gap. */
const FORM_BUTTON_ROOM = 96;

/**
 * A scrolling form. On iOS and on edge-to-edge Android (where the window no longer resizes for
 * the keyboard) it scrolls the focused field above the keyboard with room for the button under
 * it, and a tap on a button works while the keyboard is open. The web needs none of this.
 */
/** What a screen can do with its form: scroll it, e.g. to the first field with an error. */
export type FormScrollRef = ComponentRef<typeof ScrollView>;

export function FormScroll({ children, ref, ...rest }: ScrollViewProps & { ref?: Ref<FormScrollRef> }) {
  if (Platform.OS === 'web') {
    return (
      <ScrollView ref={ref} keyboardShouldPersistTaps="handled" {...rest}>
        {children}
      </ScrollView>
    );
  }
  return (
    <KeyboardAwareScrollView ref={ref as Ref<KeyboardAwareScrollViewRef>} bottomOffset={FORM_BUTTON_ROOM} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" {...rest}>
      {children}
    </KeyboardAwareScrollView>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}) {
  const theme = useTheme();
  const background = variant === 'primary' ? theme.accent : 'transparent';
  const color = variant === 'primary' ? theme.onAccent : variant === 'danger' ? theme.danger : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        variant !== 'primary' && { borderWidth: 1, borderColor: variant === 'danger' ? theme.danger : theme.text },
      ]}>
      <ThemedText type="label" style={{ color }}>{label}</ThemedText>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? theme.accent : theme.backgroundSelected,
          borderColor: selected ? theme.accent : theme.backgroundSelected,
        },
      ]}>
      <ThemedText type="small" style={{ color: selected ? theme.onAccent : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  const theme = useTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: Spacing.one }}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
          rest.multiline && { minHeight: 110, textAlignVertical: 'top' },
          style,
        ]}
        {...rest}
      />
    </View>
  );
}

export function Card({ children, style, ...rest }: ViewProps) {
  const theme = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, style]}
      {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.three, gap: Spacing.three },
  button: { borderRadius: Radius.pill, minHeight: 52, paddingHorizontal: Spacing.four, alignItems: 'center', justifyContent: 'center' },
  chip: { borderRadius: Radius.pill, borderWidth: 1, minHeight: 36, paddingVertical: 8, paddingHorizontal: 14, justifyContent: 'center' },
  input: { borderRadius: Radius.small, borderWidth: 1, padding: 14, fontSize: 16, fontFamily: FontFaces.body },
  card: { borderRadius: Radius.medium, borderWidth: 1, padding: Spacing.four, gap: Spacing.two },
});
