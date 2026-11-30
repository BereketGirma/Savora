import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, MIN_TOUCH_TARGET, spacing } from '@/theme';
import { AppText } from './AppText';

interface ListRowProps {
  title: string;
  subtitle?: string;
  /** Right-aligned content, e.g. an amount. */
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  divider?: boolean;
}

export function ListRow({
  title,
  subtitle,
  trailing,
  onPress,
  accessibilityLabel,
  divider,
}: ListRowProps) {
  const content = (
    <>
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {onPress ? (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={colors.textMuted}
          importantForAccessibility="no"
        />
      ) : null}
    </>
  );

  if (!onPress) {
    return (
      <View
        style={[styles.row, divider && styles.divider]}
        accessible
        accessibilityLabel={accessibilityLabel}
      >
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, divider && styles.divider, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH_TARGET + spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1, gap: spacing.xxs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.6 },
});
