import { formatMoney, type GoalPlan, type PlanStrategy } from '@savora/finance-core';
import type { CurrencyCode } from '@savora/finance-models';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { StatusBadge } from '@/components/StatusBadge';
import { formatMonth } from '@/services/dates';
import { STRATEGY_LABELS } from '@/services/plan-labels';
import { colors, spacing } from '@/theme';

interface StrategyComparisonProps {
  rows: readonly { strategy: PlanStrategy; plan: GoalPlan }[];
  currency: CurrencyCode;
}

/** Side-by-side summary of the standard strategies for one goal. */
export function StrategyComparison({ rows, currency }: StrategyComparisonProps) {
  return (
    <Card style={styles.card}>
      {rows.map(({ strategy, plan }, index) => {
        const touched = plan.plan.adjustments.filter((a) => a.reductionMinor > 0).length;
        return (
          <View
            key={strategy}
            style={[styles.row, index > 0 && styles.divider]}
            accessible
            accessibilityLabel={`${STRATEGY_LABELS[strategy]}: save ${formatMoney(plan.plannedMonthlySavingsMinor, currency)} per month`}
          >
            <View style={styles.header}>
              <AppText variant="bodyStrong">{STRATEGY_LABELS[strategy]}</AppText>
              <StatusBadge status={plan.status} />
            </View>
            <AppText variant="caption" color="textSecondary">
              Save {formatMoney(plan.plannedMonthlySavingsMinor, currency)}/month ·{' '}
              {touched === 0
                ? 'no spending changes'
                : `${touched} categor${touched === 1 ? 'y' : 'ies'} reduced by ${formatMoney(plan.plan.totalReductionMinor, currency)}`}
            </AppText>
            <AppText variant="caption" color="textMuted">
              {plan.projectedCompletion
                ? `Reached around ${formatMonth(plan.projectedCompletion)}`
                : 'No completion date at this rate'}
              {touched > 0 ? ` · disruption ${plan.plan.disruptionScore.toFixed(1)}` : ''}
            </AppText>
          </View>
        );
      })}
      <AppText variant="caption" color="textMuted">
        Disruption is a relative score: lower means gentler changes.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0 },
  row: { gap: spacing.xxs, paddingVertical: spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
