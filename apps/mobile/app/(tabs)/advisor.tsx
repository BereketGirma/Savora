import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';

export default function AdvisorScreen() {
  return (
    <Screen title="Advisor" subtitle="Explanations for your financial plans">
      <EmptyState
        icon="sparkles-outline"
        title="Not available yet"
        message="A future optional advisor will run entirely on this device and explain figures produced by Savora's tested calculation engine. It will never send your data to a cloud AI service and will never change your records."
      />
    </Screen>
  );
}
