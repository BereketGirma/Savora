import { explainGoalPlan, formatMoney, type GoalPlan } from '@savora/finance-core';
import type { CurrencyCode } from '@savora/finance-models';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { StatusBadge } from '@/components/StatusBadge';
import { colors, spacing } from '@/theme';

interface PlanCardProps {
  plan: GoalPlan;
  currency: CurrencyCode;
  categoryName: (id: string) => string;
  /** Marks figures as hypothetical when a what-if scenario is active. */
  hypothetical: boolean;
}

/** The selected plan: status, plain-language explanation, and per-category changes. */
export function PlanCard({ plan, currency, categoryName, hypothetical }: PlanCardProps) {
  const lines = explainGoalPlan(plan, currency, categoryName);
  const changes = plan.plan.adjustments.filter((a) => a.reductionMinor > 0);

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <StatusBadge status={plan.status} />
        <AppText variant="caption" color="textMuted">
          {hypothetical ? 'What-if estimate' : 'Estimate from recent months'}
        </AppText>
      </View>
      {lines
        .filter((line) => !line.startsWith('• ') || plan.status === 'out_of_reach')
        .map((line) => (
          <AppText key={line} color={line.startsWith('• ') ? 'textSecondary' : 'text'}>
            {line}
          </AppText>
        ))}
      {plan.status === 'needs_changes' && changes.length > 0 ? (
        <View style={styles.table}>
          {changes.map((change, index) => (
            <View key={change.categoryId} style={[styles.change, index > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{categoryName(change.categoryId)}</AppText>
                <AppText variant="caption" color="textMuted">
                  {formatMoney(change.currentMinor, currency)} →{' '}
                  {formatMoney(change.proposedMinor, currency)} per month
                </AppText>
              </View>
              <AppText variant="bodyStrong" color="accent">
                −{formatMoney(change.reductionMinor, currency)}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      <AppText variant="caption" color="textMuted">
        Suggestions only. Nothing changes until you choose to spend differently.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  table: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
});
