import { formatMoney } from '@savora/finance-core';
import type { TransactionListItem } from '@savora/finance-db';
import { formatIsoDate } from '@/services/dates';
import { ListRow } from './ListRow';
import { MoneyText } from './MoneyText';

interface TransactionRowProps {
  transaction: TransactionListItem;
  onPress: () => void;
  divider?: boolean;
  showAccount?: boolean;
}

export function TransactionRow({
  transaction,
  onPress,
  divider,
  showAccount,
}: TransactionRowProps) {
  const isTransfer = transaction.transferGroupId !== null;
  const category = isTransfer ? 'Transfer' : (transaction.categoryName ?? 'Uncategorized');
  const subtitle = [
    formatIsoDate(transaction.date),
    category,
    showAccount ? transaction.accountName : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const amount = formatMoney(transaction.amountMinor, transaction.currency);

  return (
    <ListRow
      title={transaction.description}
      subtitle={subtitle}
      divider={divider}
      onPress={onPress}
      accessibilityLabel={`${transaction.description}, ${amount}, ${subtitle}`}
      trailing={
        <MoneyText
          amountMinor={transaction.amountMinor}
          currency={transaction.currency}
          variant="bodyStrong"
          tone={isTransfer ? 'neutral' : 'signed'}
        />
      }
    />
  );
}
