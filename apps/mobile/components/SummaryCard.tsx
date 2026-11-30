import type { CurrencyCode, MinorUnits } from '@savora/finance-models';
import { formatMoney } from '@savora/finance-core';
import { StyleSheet } from 'react-native';
import { Card } from './Card';
import { AppText } from './AppText';
import { MoneyText } from './MoneyText';

interface SummaryCardProps {
  label: string;
  amountMinor: MinorUnits;
  currency: CurrencyCode;
  caption?: string;
  tone?: 'neutral' | 'signed';
}

/** A labeled headline figure, e.g. "Monthly income". */
export function SummaryCard({ label, amountMinor, currency, caption, tone }: SummaryCardProps) {
  return (
    <Card
      style={styles.card}
      accessible
      accessibilityLabel={`${label}: ${formatMoney(amountMinor, currency)}${caption ? `. ${caption}` : ''}`}
    >
      <AppText variant="label" color="textSecondary">
        {label}
      </AppText>
      <MoneyText amountMinor={amountMinor} currency={currency} tone={tone} />
      {caption ? (
        <AppText variant="caption" color="textMuted">
          {caption}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, flexBasis: '45%' },
});
