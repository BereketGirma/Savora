import type { CurrencyCode } from '@savora/finance-models';
import { formatMoney, type GoalProgress } from '@savora/finance-core';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { spacing } from '@/theme';
import { AppText } from './AppText';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';

interface GoalProgressCardProps {
  name: string;
  currency: CurrencyCode;
  progress: GoalProgress;
  /** Optional deadline, already formatted for display. */
  deadlineLabel?: string;
  /** Extra content below the progress, e.g. the plan status. */
  footer?: ReactNode;
  onPress?: () => void;
}

export function GoalProgressCard({
  name,
  currency,
  progress,
  deadlineLabel,
  footer,
  onPress,
}: GoalProgressCardProps) {
  const saved = formatMoney(progress.savedMinor, currency);
  const target = formatMoney(progress.targetMinor, currency);
  const percent = Math.round(progress.ratio * 100);

  const card = (
    <Card style={styles.card}>
      <View style={styles.row}>
        <AppText variant="bodyStrong" style={styles.name}>
          {name}
        </AppText>
        <AppText variant="label" color="accent">
          {percent}%
        </AppText>
      </View>
      <ProgressBar
        ratio={progress.ratio}
        accessibilityLabel={`${name}: ${saved} saved of ${target}`}
      />
      <View style={styles.row}>
        <AppText variant="caption" color="textSecondary">
          {saved} of {target}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {progress.isComplete
            ? 'Goal reached'
            : `${formatMoney(progress.remainingMinor, currency)} to go`}
        </AppText>
      </View>
      {deadlineLabel ? (
        <AppText variant="caption" color="textMuted">
          Target date: {deadlineLabel}
        </AppText>
      ) : null}
      {footer}
    </Card>
  );

  if (!onPress) return card;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${percent}% saved, ${saved} of ${target}`}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {card}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
});
