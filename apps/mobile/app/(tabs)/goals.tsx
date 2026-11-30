import { formatMoney } from '@savora/finance-core';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { GoalProgressCard } from '@/components/GoalProgressCard';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { StatusView } from '@/components/StatusView';
import { useQuery } from '@/hooks/use-query';
import { formatIsoDate, formatMonth, todayIsoDate } from '@/services/dates';
import {
  buildGoalsOverview,
  loadPlanningData,
  type PlanningData,
  savedPlanAdherence,
} from '@/services/goal-planning';
import { spacing } from '@/theme';

export default function GoalsScreen() {
  const today = todayIsoDate();
  const data = useQuery((repos) => loadPlanningData(repos, today), [today]);
  const overview = useMemo(
    () => (data.data ? buildGoalsOverview(data.data, today) : null),
    [data.data, today],
  );
  const baseline = overview?.baseline ?? null;
  const currency = data.data?.currency ?? null;
  const irregularTotal = (baseline?.categories ?? [])
    .filter((c) => c.irregular)
    .reduce((sum, c) => sum + c.averageSpendMinor, 0);

  return (
    <Screen title="Goals" subtitle="Savings targets and realistic plans">
      <StatusView
        loading={data.status === 'loading' && !data.data}
        error={data.status === 'error' ? data.error : null}
      />

      {baseline && currency ? (
        <Card>
          <AppText variant="label" color="textSecondary">
            TYPICAL MONTH · ESTIMATE
          </AppText>
          <AppText
            variant="amount"
            color={baseline.averageSurplusMinor >= 0 ? 'positive' : 'negative'}
          >
            {formatMoney(baseline.averageSurplusMinor, currency)} left to save
          </AppText>
          <AppText variant="caption" color="textMuted">
            {formatMoney(baseline.averageIncomeMinor, currency)} income −{' '}
            {formatMoney(baseline.averageExpensesMinor, currency)} expenses, averaged over{' '}
            {baseline.months.length === 1
              ? formatMonth(baseline.months[0]!)
              : `${formatMonth(baseline.months[0]!)} – ${formatMonth(baseline.months[baseline.months.length - 1]!)}`}
            {baseline.isPartial ? ' (month in progress, so this will change)' : ''}.
          </AppText>
          {baseline.uncategorizedSpendMinor > 0 ? (
            <AppText variant="caption" color="textMuted">
              {formatMoney(baseline.uncategorizedSpendMinor, currency)}/month is uncategorized and
              is not suggested for cuts.
            </AppText>
          ) : null}
          {irregularTotal > 0 ? (
            <AppText variant="caption" color="textMuted">
              Includes about {formatMoney(irregularTotal, currency)}/month set aside for occasional
              costs (spread over the past year).
            </AppText>
          ) : null}
        </Card>
      ) : data.data ? (
        <Card>
          <AppText color="textSecondary">
            Plans use your recent spending. Add transactions or import a CSV, and Savora will
            estimate a typical month.
          </AppText>
        </Card>
      ) : null}

      {data.data && data.data.goals.length === 0 ? (
        <EmptyState
          icon="flag-outline"
          title="No savings goals yet"
          message="Set a target, like an emergency fund, and Savora will work out how much to save each month and which spending changes would get you there."
          action={<Button label="Add a goal" onPress={() => router.push('/goal-form')} />}
        />
      ) : null}

      {overview && overview.items.length > 0 ? (
        <>
          <View style={styles.header}>
            <SectionHeader
              title="Your goals"
              caption="Funded in priority order from your typical surplus"
            />
            <Button label="Add" variant="secondary" onPress={() => router.push('/goal-form')} />
          </View>
          {overview.items.map(({ goal, progress, plan }) => (
            <GoalProgressCard
              key={goal.id}
              name={goal.name}
              currency={goal.currency}
              progress={progress}
              deadlineLabel={goal.deadline ? formatIsoDate(goal.deadline) : undefined}
              onPress={() => router.push({ pathname: '/goal/[id]', params: { id: goal.id } })}
              footer={
                plan ? (
                  <>
                    <View style={styles.footer}>
                      <StatusBadge status={plan.status} />
                      {plan.status !== 'complete' && plan.targetMonthlyMinor > 0 ? (
                        <AppText variant="caption" color="textSecondary">
                          Save {formatMoney(plan.targetMonthlyMinor, goal.currency)}/month
                        </AppText>
                      ) : null}
                    </View>
                    <FollowingSummary data={data.data!} goalId={goal.id} today={today} />
                  </>
                ) : (
                  <AppText variant="caption" color="textMuted">
                    {goal.currency !== currency
                      ? `Planning is available for ${currency ?? 'your main currency'} goals only.`
                      : 'A plan appears once there is spending history.'}
                  </AppText>
                )
              }
            />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

/** One line summarizing this month against a saved plan, if the goal has one. */
function FollowingSummary({
  data,
  goalId,
  today,
}: {
  data: PlanningData;
  goalId: string;
  today: string;
}) {
  const adherence = savedPlanAdherence(data, goalId, today);
  if (!adherence || adherence.rows.length === 0) return null;
  return (
    <AppText variant="caption" color={adherence.overCount > 0 ? 'negative' : 'textSecondary'}>
      Following a plan · {adherence.withinCount} of {adherence.rows.length} categories within it
      this month
    </AppText>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
