import { type AdherenceReport, type AdherenceStatus, formatMoney } from '@savora/finance-core';
import type { SavedPlan } from '@savora/finance-db';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { formatIsoDate } from '@/services/dates';
import { STRATEGY_LABELS } from '@/services/plan-labels';
import { type ColorToken, colors, spacing } from '@/theme';

const STATUS_TEXT: Record<AdherenceStatus, { label: string; color: ColorToken }> = {
  within: { label: 'Within plan', color: 'positive' },
  ahead_of_pace: { label: 'Ahead of pace', color: 'accent' },
  over: { label: 'Over plan', color: 'negative' },
};

interface SavedPlanCardProps {
  adherence: AdherenceReport & { plan: SavedPlan };
  monthIsComplete: boolean;
  categoryName: (id: string) => string;
  onStop: () => void;
  busy: boolean;
}

/** The plan the user chose to follow, with this month's actual spending against it. */
export function SavedPlanCard({
  adherence,
  monthIsComplete,
  categoryName,
  onStop,
  busy,
}: SavedPlanCardProps) {
  const { scenario } = adherence.plan;
  const money = (amount: number) => formatMoney(amount, scenario.currency);

  return (
    <Card style={styles.card}>
      <AppText variant="bodyStrong">
        Following the {STRATEGY_LABELS[scenario.strategy].toLowerCase()} plan
      </AppText>
      <AppText variant="caption" color="textMuted">
        Chosen {formatIsoDate(scenario.createdAt.slice(0, 10))} · aims to save{' '}
        {money(scenario.targetMonthlySavingsMinor)}/month
      </AppText>
      {adherence.rows.length === 0 ? (
        <AppText color="textSecondary">This plan needs no spending changes.</AppText>
      ) : (
        <>
          <AppText variant="label" color="textSecondary">
            {monthIsComplete ? 'THIS MONTH' : 'THIS MONTH SO FAR'} · ACTUAL SPENDING
          </AppText>
          {adherence.rows.map((row, index) => {
            const status = STATUS_TEXT[row.status];
            return (
              <View
                key={row.categoryId}
                style={[styles.row, index > 0 && styles.divider]}
                accessible
                accessibilityLabel={`${categoryName(row.categoryId)}: ${money(row.spentMinor)} of ${money(row.plannedMinor)}, ${status.label}`}
              >
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{categoryName(row.categoryId)}</AppText>
                  <AppText variant="caption" color="textMuted">
                    {money(row.spentMinor)} of {money(row.plannedMinor)} planned
                  </AppText>
                </View>
                <AppText variant="label" color={status.color}>
                  {status.label}
                </AppText>
              </View>
            );
          })}
          {!monthIsComplete ? (
            <AppText variant="caption" color="textMuted">
              “Ahead of pace” assumes even spending through the month, so treat it as a hint.
            </AppText>
          ) : null}
        </>
      )}
      <Button
        label="Stop following this plan"
        variant="secondary"
        onPress={onStop}
        disabled={busy}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
});
