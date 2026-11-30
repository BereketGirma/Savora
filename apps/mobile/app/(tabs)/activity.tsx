import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';

export default function ActivityScreen() {
  return (
    <Screen title="Activity" subtitle="Transactions, accounts, and recurring payments">
      <EmptyState
        icon="receipt-outline"
        title="No transactions yet"
        message="Account management, manual transactions, categorization, and CSV import are planned for the offline financial management phase. Everything you add will stay on this device."
      />
    </Screen>
  );
}
