import type { TransactionListItem } from '@savora/finance-db';
import { router } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { MoneyText } from '@/components/MoneyText';
import { SectionHeader } from '@/components/SectionHeader';
import { StatusView } from '@/components/StatusView';
import { TextField } from '@/components/TextField';
import { TransactionRow } from '@/components/TransactionRow';
import { useQuery } from '@/hooks/use-query';
import { colors, radii, spacing } from '@/theme';

const PAGE_SIZE = 100;

export default function ActivityScreen() {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const accounts = useQuery((repos) => repos.accounts.list(), []);
  const transactions = useQuery(
    (repos) => repos.transactions.list({ search: deferredSearch, limit }),
    [deferredSearch, limit],
  );

  const hasAccounts = (accounts.data?.length ?? 0) > 0;
  const items = transactions.data ?? [];

  const header = (
    <View style={styles.header}>
      <AppText variant="title" accessibilityRole="header">
        Activity
      </AppText>
      <StatusView
        loading={accounts.status === 'loading' && !accounts.data}
        error={
          accounts.status === 'error'
            ? accounts.error
            : transactions.status === 'error'
              ? transactions.error
              : null
        }
      />
      {accounts.data && !hasAccounts ? (
        <EmptyState
          icon="wallet-outline"
          title="Add your first account"
          message="Start with the account you spend from most, like a checking account or credit card. You can add transactions by hand or import a CSV export."
          action={<Button label="Add account" onPress={() => router.push('/account-form')} />}
        />
      ) : null}
      {hasAccounts ? (
        <>
          <View style={styles.actions}>
            <Button label="Add" onPress={() => router.push('/transaction-form')} />
            <Button
              label="Transfer"
              variant="secondary"
              onPress={() => router.push('/transfer-form')}
            />
            <Button label="Import CSV" variant="secondary" onPress={() => router.push('/import')} />
            <Button
              label="Recurring"
              variant="secondary"
              onPress={() => router.push('/recurring')}
            />
          </View>
          <SectionHeader title="Accounts" />
          <Card style={styles.accounts}>
            {accounts.data!.map((account, index) => (
              <ListRow
                key={account.id}
                title={account.name}
                subtitle={`${account.transactionCount} transaction${account.transactionCount === 1 ? '' : 's'}`}
                divider={index > 0}
                onPress={() =>
                  router.push({ pathname: '/account-form', params: { id: account.id } })
                }
                trailing={
                  <MoneyText
                    amountMinor={account.balanceMinor}
                    currency={account.currency}
                    variant="bodyStrong"
                  />
                }
              />
            ))}
            <Button
              label="Add account"
              variant="secondary"
              onPress={() => router.push('/account-form')}
            />
          </Card>
          <SectionHeader title="Transactions" />
          <TextField
            label="Search"
            value={search}
            onChangeText={(text) => {
              setSearch(text);
              setLimit(PAGE_SIZE);
            }}
            placeholder="Description or merchant"
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <FlatList<TransactionListItem>
        data={hasAccounts ? items : []}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => (
          <View
            style={[
              styles.item,
              index === 0 && styles.firstItem,
              index === items.length - 1 && styles.lastItem,
            ]}
          >
            <TransactionRow
              transaction={item}
              divider={index > 0}
              showAccount={(accounts.data?.length ?? 0) > 1}
              onPress={() =>
                router.push({ pathname: '/transaction-form', params: { id: item.id } })
              }
            />
          </View>
        )}
        ListEmptyComponent={
          hasAccounts && transactions.status === 'success' ? (
            <AppText color="textSecondary" style={styles.empty}>
              {deferredSearch
                ? `No transactions match "${deferredSearch}".`
                : 'No transactions yet.'}
            </AppText>
          ) : undefined
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (transactions.status === 'success' && items.length >= limit)
            setLimit((l) => l + PAGE_SIZE);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: { gap: spacing.lg, marginBottom: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  accounts: { gap: 0 },
  item: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  firstItem: {
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  lastItem: {
    borderBottomLeftRadius: radii.lg,
    borderBottomRightRadius: radii.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  empty: { textAlign: 'center', padding: spacing.lg },
});
