import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';

export default function GoalsScreen() {
  return (
    <Screen title="Goals" subtitle="Savings targets and plans">
      <EmptyState
        icon="flag-outline"
        title="No savings goals yet"
        message="Creating goals, tracking progress, and comparing savings plans are planned for the savings optimization phase."
      />
    </Screen>
  );
}
