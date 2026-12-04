import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { DatabaseGate } from '@/components/DatabaseGate';
import { DatabaseProvider } from '@/hooks/database-context';
import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <DatabaseProvider>
      <StatusBar style="dark" />
      <DatabaseGate>
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: colors.background },
            headerTintColor: colors.accent,
            headerTitleStyle: { color: colors.text },
            headerStyle: { backgroundColor: colors.surface },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="account-form" options={{ presentation: 'modal', title: 'Account' }} />
          <Stack.Screen
            name="transaction-form"
            options={{ presentation: 'modal', title: 'Transaction' }}
          />
          <Stack.Screen
            name="transfer-form"
            options={{ presentation: 'modal', title: 'Transfer' }}
          />
          <Stack.Screen name="categories" options={{ title: 'Categories' }} />
          <Stack.Screen
            name="category-form"
            options={{ presentation: 'modal', title: 'Category' }}
          />
          <Stack.Screen name="import" options={{ title: 'Import CSV' }} />
          <Stack.Screen name="goal/[id]" options={{ title: 'Goal' }} />
          <Stack.Screen name="recurring" options={{ title: 'Recurring payments' }} />
          <Stack.Screen name="bank-connections" options={{ title: 'Bank connections' }} />
          <Stack.Screen name="backup" options={{ title: 'Backup and restore' }} />
          <Stack.Screen name="goal-form" options={{ presentation: 'modal', title: 'Goal' }} />
        </Stack>
      </DatabaseGate>
    </DatabaseProvider>
  );
}
