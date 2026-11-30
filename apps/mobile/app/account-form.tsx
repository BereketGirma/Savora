import { minorToDecimalString, parseAmountToMinor } from '@savora/finance-core';
import { type Account, type AccountType, CurrencyCodeSchema } from '@savora/finance-models';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { Button } from '@/components/Button';
import { ChipSelect } from '@/components/ChipSelect';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { StatusView } from '@/components/StatusView';
import { TextField } from '@/components/TextField';
import { useFormSubmit } from '@/hooks/use-form-submit';
import { useMutation, useQuery } from '@/hooks/use-query';

const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: 'checking', label: 'Checking' },
  { value: 'savings', label: 'Savings' },
  { value: 'credit_card', label: 'Credit card' },
  { value: 'cash', label: 'Cash' },
  { value: 'investment', label: 'Investment' },
  { value: 'loan', label: 'Loan' },
  { value: 'other', label: 'Other' },
];

export default function AccountFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useQuery((repos) => (id ? repos.accounts.get(id) : Promise.resolve(null)), [id]);
  if (id && !existing.data) {
    return (
      <StatusView
        loading={existing.status === 'loading'}
        error={existing.status === 'error' ? existing.error : null}
      />
    );
  }
  return <AccountForm account={existing.data ?? null} />;
}

/** Initializes its fields once from `account`; later reloads don't overwrite in-progress edits. */
function AccountForm({ account }: { account: Account | null }) {
  const id = account?.id;
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();

  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'checking');
  const [currency, setCurrency] = useState(account?.currency ?? 'USD');
  const [openingBalance, setOpeningBalance] = useState(
    account ? minorToDecimalString(account.openingBalanceMinor, account.currency) : '0',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = 'Enter a name';
    const currencyCode = currency.trim().toUpperCase();
    if (!CurrencyCodeSchema.safeParse(currencyCode).success) {
      nextErrors.currency = 'Use a 3-letter currency code, e.g. USD';
    }
    const balance = nextErrors.currency
      ? null
      : parseAmountToMinor(openingBalance || '0', currencyCode);
    if (balance && !balance.ok) nextErrors.openingBalance = balance.error;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !balance?.ok) return;

    void submit(async () => {
      const input = { name: name.trim(), type, openingBalanceMinor: balance.value };
      await mutate((repos) =>
        id
          ? repos.accounts.update(id, input)
          : repos.accounts.create({ ...input, currency: currencyCode }),
      );
      router.back();
    });
  };

  const confirmDelete = () => {
    if (!id || !account) return;
    Alert.alert(
      `Delete "${account.name}"?`,
      'The account and all of its transactions will be permanently deleted from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            void submit(async () => {
              await mutate((repos) => repos.accounts.delete(id));
              router.back();
            }),
        },
      ],
    );
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: id ? 'Edit account' : 'New account' }} />
      <FormError message={formError} />
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Everyday Checking"
        error={errors.name}
        autoFocus={!id}
        maxLength={100}
      />
      <ChipSelect label="Type" options={ACCOUNT_TYPES} value={type} onChange={setType} />
      <TextField
        label="Currency"
        value={currency}
        onChangeText={(text) => setCurrency(text.toUpperCase())}
        autoCapitalize="characters"
        maxLength={3}
        editable={!id}
        error={errors.currency}
        hint={id ? 'Currency cannot change after transactions are recorded.' : undefined}
      />
      <TextField
        label="Opening balance"
        value={openingBalance}
        onChangeText={setOpeningBalance}
        keyboardType="numbers-and-punctuation"
        error={errors.openingBalance}
        hint="Balance before the first transaction you'll record. Use a negative number for money owed."
      />
      <Button label={saving ? 'Saving…' : 'Save account'} onPress={save} disabled={saving} block />
      {id ? (
        <Button
          label="Delete account"
          variant="destructive"
          onPress={confirmDelete}
          disabled={saving}
          block
        />
      ) : null}
    </FormScreen>
  );
}
