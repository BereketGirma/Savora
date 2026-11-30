import { Pressable, StyleSheet } from 'react-native';
import { colors, MIN_TOUCH_TARGET, radii, spacing } from '@/theme';
import { AppText } from './AppText';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'destructive';
  accessibilityHint?: string;
  disabled?: boolean;
  /** Stretch to the container width. */
  block?: boolean;
}

const LABEL_COLOR = {
  primary: 'textOnAccent',
  secondary: 'accent',
  destructive: 'negative',
} as const;

export function Button({
  label,
  onPress,
  variant = 'primary',
  accessibilityHint,
  disabled,
  block,
}: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        pressed && styles[`${variant}Pressed`],
        block && styles.block,
        disabled && styles.disabled,
      ]}
    >
      <AppText variant="bodyStrong" color={LABEL_COLOR[variant]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  primary: { backgroundColor: colors.accent },
  primaryPressed: { backgroundColor: colors.accentPressed },
  secondary: { backgroundColor: colors.accentSoft },
  secondaryPressed: { backgroundColor: colors.accentTrack },
  destructive: { backgroundColor: colors.negativeSoft },
  destructivePressed: { opacity: 0.7 },
  block: { alignSelf: 'stretch' },
  disabled: { opacity: 0.45 },
});
