import { parseAmountToMinor } from '@savora/finance-core';
import { IsoDateSchema } from '@savora/finance-models';
import { router } from 'expo-router';
import { useState } from 'react';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ChipSelect } from '@/components/ChipSelect';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { StatusView } from '@/components/StatusView';
import { TextField } from '@/components/TextField';
import { useFormSubmit } from '@/hooks/use-form-submit';
import { useMutation, useQuery } from '@/hooks/use-query';
import { todayIsoDate } from '@/services/dates';

export default function TransferFormScreen() {
  const accounts = useQuery((repos) => repos.accounts.list(), []);
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();

  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [description, setDescription] = useState('Transfer');
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (accounts.status !== 'success') {
    return (
      <StatusView
        loading={accounts.status === 'loading'}
        error={accounts.status === 'error' ? accounts.error : null}
      />
    );
  }
  if (accounts.data.length < 2) {
    return (
      <FormScreen>
        <EmptyState
          icon="swap-horizontal-outline"
          title="Transfers need two accounts"
          message="Add another account, such as a savings account, to record money moving between them."
          action={<Button label="Add account" onPress={() => router.replace('/account-form')} />}
        />
      </FormScreen>
    );
  }

  const options = accounts.data.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }));
  const from = accounts.data.find((a) => a.id === fromId);

  const save = () => {
    const nextErrors: Record<string, string> = {};
    if (!fromId) nextErrors.from = 'Choose where the money comes from';
    if (!toId) nextErrors.to = 'Choose where the money goes';
    else if (toId === fromId) nextErrors.to = 'Choose a different account';
    const parsed = from ? parseAmountToMinor(amount, from.currency) : null;
    if (parsed && !parsed.ok) nextErrors.amount = parsed.error;
    else if (parsed?.ok && parsed.value <= 0) nextErrors.amount = 'Enter an amount above zero';
    if (!IsoDateSchema.safeParse(date).success) nextErrors.date = 'Use the format YYYY-MM-DD';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !fromId || !toId || !parsed?.ok) return;

    void submit(async () => {
      await mutate((repos) =>
        repos.transactions.createTransfer({
          fromAccountId: fromId,
          toAccountId: toId,
          amountMinor: parsed.value,
          date,
          description: description.trim() || 'Transfer',
        }),
      );
      router.back();
    });
  };

  return (
    <FormScreen>
      <AppText color="textSecondary">
        Moves money between your own accounts. Transfers change account balances but are not counted
        as income or spending.
      </AppText>
      <FormError message={formError} />
      <ChipSelect
        label="From"
        options={options}
        value={fromId}
        onChange={setFromId}
        error={errors.from}
      />
      <ChipSelect label="To" options={options} value={toId} onChange={setToId} error={errors.to} />
      <TextField
        label={`Amount${from ? ` (${from.currency})` : ''}`}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0.00"
        error={errors.amount}
      />
      <TextField
        label="Date (YYYY-MM-DD)"
        value={date}
        onChangeText={setDate}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        error={errors.date}
      />
      <TextField
        label="Description"
        value={description}
        onChangeText={setDescription}
        maxLength={500}
      />
      <Button label={saving ? 'Saving…' : 'Save transfer'} onPress={save} disabled={saving} block />
    </FormScreen>
  );
}
