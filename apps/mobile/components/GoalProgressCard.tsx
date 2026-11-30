import type { CurrencyCode } from '@savora/finance-models';
import { formatMoney, type GoalProgress } from '@savora/finance-core';
import { StyleSheet, View } from 'react-native';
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
}

export function GoalProgressCard({
  name,
  currency,
  progress,
  deadlineLabel,
}: GoalProgressCardProps) {
  const saved = formatMoney(progress.savedMinor, currency);
  const target = formatMoney(progress.targetMinor, currency);
  const percent = Math.round(progress.ratio * 100);

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <AppText variant="bodyStrong">{name}</AppText>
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
    </Card>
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
});
