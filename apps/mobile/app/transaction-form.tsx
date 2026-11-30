import { formatMoney, minorToDecimalString, parseAmountToMinor } from '@savora/finance-core';
import type { AccountWithBalance } from '@savora/finance-db';
import { type Category, IsoDateSchema, type Transaction } from '@savora/finance-models';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ChipSelect } from '@/components/ChipSelect';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { StatusView } from '@/components/StatusView';
import { TextField } from '@/components/TextField';
import { useFormSubmit } from '@/hooks/use-form-submit';
import { useMutation, useQuery } from '@/hooks/use-query';
import { addDays, formatIsoDate, todayIsoDate } from '@/services/dates';

type Direction = 'expense' | 'income';
const UNCATEGORIZED = 'none';

const DIRECTIONS: { value: Direction; label: string }[] = [
  { value: 'expense', label: 'Money out' },
  { value: 'income', label: 'Money in' },
];

export default function TransactionFormScreen() {
  const { id, accountId: initialAccountId } = useLocalSearchParams<{
    id?: string;
    accountId?: string;
  }>();
  const query = useQuery(
    async (repos) => ({
      accounts: await repos.accounts.list(),
      categories: await repos.categories.list(),
      transaction: id ? await repos.transactions.get(id) : null,
    }),
    [id],
  );
  if (!query.data) {
    return (
      <StatusView
        loading={query.status === 'loading'}
        error={query.status === 'error' ? query.error : null}
      />
    );
  }
  return <TransactionForm data={query.data} initialAccountId={initialAccountId ?? null} />;
}

interface TransactionFormData {
  accounts: AccountWithBalance[];
  categories: Category[];
  transaction: Transaction | null;
}

function TransactionForm({
  data,
  initialAccountId,
}: {
  data: TransactionFormData;
  initialAccountId: string | null;
}) {
  const { transaction } = data;
  const id = transaction?.id;
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();

  const today = todayIsoDate();
  const [direction, setDirection] = useState<Direction>(
    transaction && transaction.amountMinor > 0 ? 'income' : 'expense',
  );
  const [amount, setAmount] = useState(
    transaction
      ? minorToDecimalString(Math.abs(transaction.amountMinor), transaction.currency)
      : '',
  );
  const [date, setDate] = useState(transaction?.date ?? today);
  const [description, setDescription] = useState(transaction?.description ?? '');
  const [accountId, setAccountId] = useState<string | null>(
    transaction?.accountId ??
      initialAccountId ??
      (data.accounts.length === 1 ? data.accounts[0]!.id : null),
  );
  const [categoryId, setCategoryId] = useState<string>(transaction?.categoryId ?? UNCATEGORIZED);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const categoryOptions = useMemo(
    () => [
      { value: UNCATEGORIZED, label: 'Uncategorized' },
      ...data.categories
        .filter((c) => c.type === direction)
        .map((c) => ({ value: c.id, label: c.name })),
    ],
    [data.categories, direction],
  );

  if (data.accounts.length === 0) {
    return (
      <FormScreen>
        <EmptyState
          icon="wallet-outline"
          title="Add an account first"
          message="Transactions belong to an account, such as a checking account or credit card."
          action={<Button label="Add account" onPress={() => router.replace('/account-form')} />}
        />
      </FormScreen>
    );
  }

  const deleteTransaction = () => {
    if (!id) return;
    const isTransfer = Boolean(transaction?.transferGroupId);
    Alert.alert(
      isTransfer ? 'Delete this transfer?' : 'Delete this transaction?',
      isTransfer ? 'Both sides of the transfer will be deleted.' : 'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            void submit(async () => {
              await mutate((repos) => repos.transactions.delete(id));
              router.back();
            }),
        },
      ],
    );
  };

  // Transfers keep both legs in sync, so they are read-only here.
  if (transaction?.transferGroupId) {
    return (
      <FormScreen>
        <Stack.Screen options={{ title: 'Transfer' }} />
        <FormError message={formError} />
        <Card>
          <AppText variant="bodyStrong">{transaction.description}</AppText>
          <AppText>{formatMoney(transaction.amountMinor, transaction.currency)}</AppText>
          <AppText variant="caption" color="textMuted">
            {formatIsoDate(transaction.date)} ·{' '}
            {data.accounts.find((a) => a.id === transaction.accountId)?.name}
          </AppText>
        </Card>
        <AppText variant="caption" color="textMuted">
          Transfers move money between your own accounts and are not counted as income or spending.
          To change one, delete it and record it again.
        </AppText>
        <Button label="Delete transfer" variant="destructive" onPress={deleteTransaction} block />
      </FormScreen>
    );
  }

  const account = data.accounts.find((a) => a.id === accountId);
  const save = () => {
    const nextErrors: Record<string, string> = {};
    if (!account) nextErrors.account = 'Choose an account';
    const parsed = account ? parseAmountToMinor(amount, account.currency) : null;
    if (parsed && !parsed.ok) nextErrors.amount = parsed.error;
    else if (parsed?.ok && parsed.value <= 0) {
      nextErrors.amount = 'Enter an amount above zero. Use Money out / Money in for direction.';
    }
    if (!IsoDateSchema.safeParse(date).success) nextErrors.date = 'Use the format YYYY-MM-DD';
    if (!description.trim()) nextErrors.description = 'Enter a description';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !account || !parsed?.ok) return;

    const input = {
      accountId: account.id,
      categoryId: categoryId === UNCATEGORIZED ? null : categoryId,
      date,
      description: description.trim(),
      amountMinor: direction === 'expense' ? -parsed.value : parsed.value,
    };
    void submit(async () => {
      await mutate((repos) =>
        id ? repos.transactions.update(id, input) : repos.transactions.create(input),
      );
      router.back();
    });
  };

  const changeDirection = (next: Direction) => {
    setDirection(next);
    // A category of the other kind no longer applies.
    const current = data.categories.find((c) => c.id === categoryId);
    if (current && current.type !== next) setCategoryId(UNCATEGORIZED);
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: id ? 'Edit transaction' : 'New transaction' }} />
      <FormError message={formError} />
      <ChipSelect
        label="Direction"
        options={DIRECTIONS}
        value={direction}
        onChange={changeDirection}
      />
      <TextField
        label={`Amount${account ? ` (${account.currency})` : ''}`}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0.00"
        error={errors.amount}
        autoFocus={!id}
      />
      <TextField
        label="Description"
        value={description}
        onChangeText={setDescription}
        placeholder="e.g. Fresh Market"
        error={errors.description}
        maxLength={500}
      />
      <ChipSelect
        label="Date"
        options={[
          { value: today, label: 'Today' },
          { value: addDays(today, -1), label: 'Yesterday' },
        ]}
        value={date}
        onChange={setDate}
      />
      <TextField
        label="Date (YYYY-MM-DD)"
        value={date}
        onChangeText={setDate}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        error={errors.date}
      />
      <ChipSelect
        label="Account"
        options={data.accounts.map((a) => ({ value: a.id, label: a.name }))}
        value={accountId}
        onChange={setAccountId}
        error={errors.account}
      />
      <ChipSelect
        label="Category"
        options={categoryOptions}
        value={categoryId}
        onChange={setCategoryId}
      />
      <Button
        label={saving ? 'Saving…' : 'Save transaction'}
        onPress={save}
        disabled={saving}
        block
      />
      {id ? (
        <Button
          label="Delete transaction"
          variant="destructive"
          onPress={deleteTransaction}
          disabled={saving}
          block
        />
      ) : null}
    </FormScreen>
  );
}
