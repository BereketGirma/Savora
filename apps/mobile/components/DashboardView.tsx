import { StyleSheet, View } from 'react-native';
import { formatIsoDate } from '@/services/dates';
import type { DashboardModel } from '@/services/dashboard';
import { spacing } from '@/theme';
import { AppText } from './AppText';
import { CategorySpendingList } from './CategorySpendingList';
import { GoalProgressCard } from './GoalProgressCard';
import { SectionHeader } from './SectionHeader';
import { SummaryCard } from './SummaryCard';

/** Dashboard body shared by real and demo data. The caller adds any data-source labeling. */
export function DashboardView({ model }: { model: DashboardModel }) {
  const { currency, cashFlow } = model;
  const ratePercent = model.savingsRate === null ? null : Math.round(model.savingsRate * 100);

  return (
    <>
      <SectionHeader
        title="This month"
        caption="Transfers between your own accounts are excluded"
      />
      <View style={styles.grid}>
        <SummaryCard
          label="Monthly income"
          amountMinor={cashFlow.incomeMinor}
          currency={currency}
        />
        <SummaryCard
          label="Monthly expenses"
          amountMinor={cashFlow.expensesMinor}
          currency={currency}
        />
        <SummaryCard
          label="Available after expenses"
          amountMinor={cashFlow.netMinor}
          currency={currency}
          tone="signed"
          caption={ratePercent === null ? undefined : `${ratePercent}% of income`}
        />
        <SummaryCard
          label="Current savings"
          amountMinor={model.currentSavingsMinor}
          currency={currency}
          caption="Savings account balances"
        />
      </View>
      {model.excludedOtherCurrencyCount > 0 ? (
        <AppText variant="caption" color="textMuted">
          {model.excludedOtherCurrencyCount} transaction
          {model.excludedOtherCurrencyCount === 1 ? '' : 's'} in other currencies are not included.
        </AppText>
      ) : null}

      {model.categories.length > 0 ? (
        <>
          <SectionHeader title="Spending by category" />
          <CategorySpendingList rows={model.categories} currency={currency} />
        </>
      ) : null}

      {model.goals.length > 0 ? (
        <>
          <SectionHeader title="Savings goals" caption="Progress reflects amounts already saved" />
          {model.goals.map(({ goal, progress }) => (
            <GoalProgressCard
              key={goal.id}
              name={goal.name}
              currency={goal.currency}
              progress={progress}
              deadlineLabel={goal.deadline ? formatIsoDate(goal.deadline) : undefined}
            />
          ))}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
