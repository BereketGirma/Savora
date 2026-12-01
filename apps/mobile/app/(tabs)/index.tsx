import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { DashboardView } from '@/components/DashboardView';
import { DemoDataBanner } from '@/components/DemoDataBanner';
import { EmptyState } from '@/components/EmptyState';
import { InsightsList } from '@/components/InsightsList';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { StatusView } from '@/components/StatusView';
import { UpcomingPayments } from '@/components/UpcomingPayments';
import { demoDataset } from '@/demo/demo-dataset';
import { useQuery } from '@/hooks/use-query';
import { buildDashboard } from '@/services/dashboard';
import { formatMonth, todayIsoDate } from '@/services/dates';
import { loadPlanningData } from '@/services/goal-planning';
import { buildHomeInsights } from '@/services/home-insights';
import { loadLocalDataset } from '@/services/local-dataset';
import { loadRecurring, upcomingPayments } from '@/services/recurring';
import { spacing } from '@/theme';

export default function HomeScreen() {
  const [showDemo, setShowDemo] = useState(false);
  const today = todayIsoDate();
  const local = useQuery(
    async (repos) => {
      const dataset = await loadLocalDataset(repos);
      return {
        dataset,
        planning: dataset ? await loadPlanningData(repos, today) : null,
        upcoming: dataset ? upcomingPayments(await loadRecurring(repos, today), today) : [],
        hasAccounts: (await repos.accounts.list()).length > 0,
      };
    },
    [today],
  );
  const model = useMemo(
    () => (local.data?.dataset ? buildDashboard(local.data.dataset) : null),
    [local.data],
  );
  const insights = useMemo(
    () =>
      local.data?.dataset && local.data.planning
        ? buildHomeInsights(local.data.dataset, local.data.planning, today)
        : [],
    [local.data, today],
  );

  if (showDemo) return <DemoDashboard onExit={() => setShowDemo(false)} />;

  if (model) {
    return (
      <Screen
        title="Home"
        subtitle={`${formatMonth(model.month)} · latest month with transactions`}
      >
        {insights.length > 0 ? (
          <>
            <SectionHeader
              title="Insights"
              caption="Based on your transactions; estimates are marked"
            />
            <InsightsList insights={insights} />
          </>
        ) : null}
        {local.data?.upcoming.length ? (
          <>
            <SectionHeader title="Upcoming payments" caption="Confirmed recurring, next 14 days" />
            <UpcomingPayments items={local.data.upcoming} />
          </>
        ) : null}
        <DashboardView model={model} />
      </Screen>
    );
  }

  return (
    <Screen title="Home" subtitle="Your monthly financial picture">
      <StatusView
        loading={local.status === 'loading' && !local.data}
        error={local.status === 'error' ? local.error : null}
      />
      {local.data ? (
        <EmptyState
          icon="wallet-outline"
          title="No transactions yet"
          message="Add transactions or import a CSV from your bank to see your monthly summary. Everything stays encrypted on this device."
          action={
            <View style={styles.actions}>
              {local.data.hasAccounts ? (
                <>
                  <Button
                    label="Add transaction"
                    onPress={() => router.push('/transaction-form')}
                  />
                  <Button
                    label="Import CSV"
                    variant="secondary"
                    onPress={() => router.push('/import')}
                  />
                </>
              ) : (
                <Button label="Add an account" onPress={() => router.push('/account-form')} />
              )}
              <Button
                label="Preview with demo data"
                variant="secondary"
                accessibilityHint="Shows the dashboard filled with fictional sample data"
                onPress={() => setShowDemo(true)}
              />
            </View>
          }
        />
      ) : null}
    </Screen>
  );
}

function DemoDashboard({ onExit }: { onExit: () => void }) {
  const model = useMemo(() => buildDashboard(demoDataset), []);
  return (
    <Screen title="Home" subtitle={`${formatMonth(model.month)} · sample month`}>
      <DemoDataBanner onExit={onExit} />
      <DashboardView model={model} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
});
