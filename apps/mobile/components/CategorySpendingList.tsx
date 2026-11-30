import type { CurrencyCode, MinorUnits } from '@savora/finance-models';
import { formatMoney } from '@savora/finance-core';
import { StyleSheet, View } from 'react-native';
import { colors, spacing } from '@/theme';
import { AppText } from './AppText';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';

export interface CategorySpendingRow {
  key: string;
  name: string;
  spentMinor: MinorUnits;
  /** Share of total spending in [0, 1]. */
  share: number;
  isEssential: boolean;
}

interface CategorySpendingListProps {
  rows: readonly CategorySpendingRow[];
  currency: CurrencyCode;
}

export function CategorySpendingList({ rows, currency }: CategorySpendingListProps) {
  return (
    <Card style={styles.card}>
      {rows.map((row, index) => (
        <View key={row.key} style={[styles.row, index > 0 && styles.divider]}>
          <View style={styles.labels}>
            <AppText variant="bodyStrong" style={styles.name}>
              {row.name}
            </AppText>
            <AppText variant="bodyStrong">{formatMoney(row.spentMinor, currency)}</AppText>
          </View>
          <ProgressBar
            ratio={row.share}
            accessibilityLabel={`${row.name}: ${Math.round(row.share * 100)}% of spending`}
          />
          <AppText variant="caption" color="textMuted">
            {row.isEssential ? 'Essential' : 'Flexible'} · {Math.round(row.share * 100)}% of
            spending
          </AppText>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0, paddingVertical: spacing.xs },
  row: { gap: spacing.xs, paddingVertical: spacing.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  labels: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  name: { flexShrink: 1 },
});
