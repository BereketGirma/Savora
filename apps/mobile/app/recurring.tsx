import { formatMoney } from '@savora/finance-core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { SectionHeader } from '@/components/SectionHeader';
import { StatusView } from '@/components/StatusView';
import { useFormSubmit } from '@/hooks/use-form-submit';
import { useMutation, useQuery } from '@/hooks/use-query';
import { formatIsoDate, todayIsoDate } from '@/services/dates';
import { primaryCurrency } from '@/services/local-dataset';
import {
  confirmedMonthlyOutflowMinor,
  decisionInputFrom,
  loadRecurring,
  type RecurringItem,
} from '@/services/recurring';
import { colors, spacing } from '@/theme';

const FREQUENCY_LABELS: Record<RecurringItem['frequency'], string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};

export default function RecurringScreen() {
  const today = todayIsoDate();
  const query = useQuery(
    async (repos) => ({
      overview: await loadRecurring(repos, today),
      categories: await repos.categories.list(),
      currency: primaryCurrency(await repos.accounts.list()),
    }),
    [today],
  );
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();
  const [showDismissed, setShowDismissed] = useState(false);

  if (!query.data) {
    return (
      <StatusView
        loading={query.status === 'loading'}
        error={query.status === 'error' ? query.error : null}
      />
    );
  }
  const { overview, categories, currency } = query.data;
  const categoryName = (id: string | null) => categories.find((c) => c.id === id)?.name;

  const decide = (item: RecurringItem, status: 'confirmed' | 'dismissed') =>
    void submit(async () => {
      await mutate((repos) => repos.recurringPayments.decide(decisionInputFrom(item), status));
    });
  const forget = (item: RecurringItem) =>
    void submit(async () => {
      if (item.decisionId)
        await mutate((repos) => repos.recurringPayments.remove(item.decisionId!));
    });

  const row = (item: RecurringItem, index: number, actions: React.ReactNode) => (
    <View key={item.detectionKey} style={[styles.row, index > 0 && styles.divider]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {item.merchant}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {[
              FREQUENCY_LABELS[item.frequency],
              categoryName(item.categoryId),
              item.nextExpectedDate ? `next around ${formatIsoDate(item.nextExpectedDate)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          {!item.stillDetected ? (
            <AppText variant="caption" color="negative">
              Not seen in recent transactions. It may have stopped.
            </AppText>
          ) : null}
        </View>
        <AppText variant="bodyStrong" color={item.expectedAmountMinor < 0 ? 'text' : 'positive'}>
          {formatMoney(item.expectedAmountMinor, item.currency, { signDisplay: 'exceptZero' })}
        </AppText>
      </View>
      <View style={styles.actions}>{actions}</View>
    </View>
  );

  const nothing =
    overview.confirmed.length + overview.suggested.length + overview.dismissed.length === 0;

  return (
    <FormScreen>
      <AppText color="textSecondary">
        Savora looks for payments that repeat on a regular schedule in your transactions, on this
        device. Confirm the ones that are real. Recurring doesn&apos;t mean unnecessary: rent and
        salary are recurring too.
      </AppText>
      <FormError message={formError} />

      {nothing ? (
        <EmptyState
          icon="repeat-outline"
          title="No recurring payments found yet"
          message="Patterns appear after a payment shows up a few times on a regular schedule. Importing a few months of history helps."
        />
      ) : null}

      {overview.confirmed.length > 0 ? (
        <>
          <SectionHeader
            title="Confirmed"
            caption={
              currency
                ? `About ${formatMoney(confirmedMonthlyOutflowMinor(overview, currency), currency)}/month going out`
                : undefined
            }
          />
          <Card style={styles.card}>
            {overview.confirmed.map((item, index) =>
              row(
                item,
                index,
                <Button
                  label="Not recurring"
                  variant="secondary"
                  onPress={() => forget(item)}
                  disabled={saving}
                />,
              ),
            )}
          </Card>
        </>
      ) : null}

      {overview.suggested.length > 0 ? (
        <>
          <SectionHeader title="Suggested" caption="Detected automatically. Please confirm." />
          <Card style={styles.card}>
            {overview.suggested.map((item, index) =>
              row(
                item,
                index,
                <>
                  <Button
                    label="Confirm"
                    onPress={() => decide(item, 'confirmed')}
                    disabled={saving}
                  />
                  <Button
                    label="Dismiss"
                    variant="secondary"
                    onPress={() => decide(item, 'dismissed')}
                    disabled={saving}
                  />
                  <AppText variant="caption" color="textMuted">
                    {Math.round(item.confidence * 100)}% match
                  </AppText>
                </>,
              ),
            )}
          </Card>
        </>
      ) : null}

      {overview.dismissed.length > 0 ? (
        <>
          <Button
            label={
              showDismissed ? 'Hide dismissed' : `Show dismissed (${overview.dismissed.length})`
            }
            variant="secondary"
            onPress={() => setShowDismissed((v) => !v)}
          />
          {showDismissed ? (
            <Card style={styles.card}>
              {overview.dismissed.map((item, index) =>
                row(
                  item,
                  index,
                  <Button
                    label="Restore"
                    variant="secondary"
                    onPress={() => forget(item)}
                    disabled={saving}
                  />,
                ),
              )}
            </Card>
          ) : null}
        </>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0, paddingVertical: spacing.xs },
  row: { gap: spacing.sm, paddingVertical: spacing.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  flex: { flex: 1, gap: spacing.xxs },
});
