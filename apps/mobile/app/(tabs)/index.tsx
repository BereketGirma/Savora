import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { CategorySpendingList } from '@/components/CategorySpendingList';
import { DemoDataBanner } from '@/components/DemoDataBanner';
import { EmptyState } from '@/components/EmptyState';
import { GoalProgressCard } from '@/components/GoalProgressCard';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SummaryCard } from '@/components/SummaryCard';
import { demoDataset } from '@/demo/demo-dataset';
import { buildDashboard, formatIsoDate, formatMonth } from '@/services/dashboard';
import { spacing } from '@/theme';

export default function HomeScreen() {
  // There is no local database until Phase 2, so the only data source is the opt-in demo preview.
  const [showDemo, setShowDemo] = useState(false);

  if (!showDemo) {
    return (
      <Screen title="Home" subtitle="Your monthly financial picture">
        <EmptyState
          icon="wallet-outline"
          title="No financial data yet"
          message="Savora keeps your finances on this device only. Adding accounts and transactions arrives in a later update. Until then, you can preview the dashboard with sample figures."
          action={
            <Button
              label="Preview with demo data"
              accessibilityHint="Shows the dashboard filled with fictional sample data"
              onPress={() => setShowDemo(true)}
            />
          }
        />
      </Screen>
    );
  }

  return <DemoDashboard onExit={() => setShowDemo(false)} />;
}

function DemoDashboard({ onExit }: { onExit: () => void }) {
  const model = useMemo(() => buildDashboard(demoDataset), []);
  const { currency, cashFlow } = model;
  const ratePercent = model.savingsRate === null ? null : Math.round(model.savingsRate * 100);

  return (
    <Screen title="Home" subtitle={`${formatMonth(model.month)} · sample month`}>
      <DemoDataBanner onExit={onExit} />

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

      <SectionHeader title="Spending by category" />
      <CategorySpendingList rows={model.categories} currency={currency} />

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
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
