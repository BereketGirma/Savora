import { formatMoney } from '@savora/finance-core';
import { router } from 'expo-router';
import { formatIsoDate } from '@/services/dates';
import type { RecurringItem } from '@/services/recurring';
import { Card } from './Card';
import { ListRow } from './ListRow';
import { AppText } from './AppText';

/** Confirmed recurring payments expected soon. Dates are estimates from past patterns. */
export function UpcomingPayments({ items }: { items: readonly RecurringItem[] }) {
  return (
    <Card style={{ gap: 0 }}>
      {items.map((item, index) => (
        <ListRow
          key={item.detectionKey}
          title={item.merchant}
          subtitle={
            item.nextExpectedDate
              ? `Expected around ${formatIsoDate(item.nextExpectedDate)}`
              : undefined
          }
          divider={index > 0}
          onPress={() => router.push('/recurring')}
          trailing={
            <AppText variant="bodyStrong">
              {formatMoney(item.expectedAmountMinor, item.currency, { signDisplay: 'exceptZero' })}
            </AppText>
          }
        />
      ))}
    </Card>
  );
}
