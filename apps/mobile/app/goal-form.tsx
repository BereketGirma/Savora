import { minorToDecimalString, parseAmountToMinor } from '@savora/finance-core';
import type { AccountWithBalance } from '@savora/finance-db';
import { type GoalPriority, IsoDateSchema, type SavingsGoal } from '@savora/finance-models';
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
import { addDays, todayIsoDate } from '@/services/dates';
import { primaryCurrency } from '@/services/local-dataset';
import { PRIORITY_LABELS } from '@/services/plan-labels';

const MANUAL = 'manual';
const PRIORITIES = (['high', 'medium', 'low'] as const).map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
}));

export default function GoalFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useQuery(
    async (repos) => ({
      accounts: await repos.accounts.list(),
      goal: id ? await repos.savingsGoals.get(id) : null,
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
  return <GoalForm goal={query.data.goal} accounts={query.data.accounts} />;
}

function GoalForm({
  goal,
  accounts,
}: {
  goal: SavingsGoal | null;
  accounts: AccountWithBalance[];
}) {
  const id = goal?.id;
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();
  const today = todayIsoDate();

  const [name, setName] = useState(goal?.name ?? '');
  const [source, setSource] = useState<string>(goal?.linkedAccountId ?? MANUAL);
  const linkedAccount = accounts.find((a) => a.id === source);
  // A goal keeps its currency; a new one follows the linked account or the main currency.
  const currency = goal?.currency ?? linkedAccount?.currency ?? primaryCurrency(accounts) ?? 'USD';
  const [target, setTarget] = useState(
    goal ? minorToDecimalString(goal.targetAmountMinor, goal.currency) : '',
  );
  const [saved, setSaved] = useState(
    goal ? minorToDecimalString(goal.currentAmountMinor, goal.currency) : '0',
  );
  const [deadline, setDeadline] = useState(goal?.deadline ?? '');
  const [contribution, setContribution] = useState(
    goal?.monthlyContributionMinor
      ? minorToDecimalString(goal.monthlyContributionMinor, goal.currency)
      : '',
  );
  const [priority, setPriority] = useState<GoalPriority>(goal?.priority ?? 'medium');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const sourceOptions = [
    { value: MANUAL, label: 'Enter it myself' },
    // An existing goal's currency is fixed, so only accounts in that currency can be linked.
    ...accounts
      .filter((a) => !goal || a.currency === goal.currency)
      .map((a) => ({ value: a.id, label: `${a.name} balance` })),
  ];

  const save = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Enter a name';
    const targetAmount = parseAmountToMinor(target, currency);
    if (!targetAmount.ok) next.target = targetAmount.error;
    else if (targetAmount.value <= 0) next.target = 'Enter a target above zero';
    const savedAmount =
      source === MANUAL
        ? parseAmountToMinor(saved || '0', currency)
        : { ok: true as const, value: 0 };
    if (!savedAmount.ok) next.saved = savedAmount.error;
    else if (savedAmount.value < 0) next.saved = 'Saved amount cannot be negative';
    if (deadline && !IsoDateSchema.safeParse(deadline).success)
      next.deadline = 'Use the format YYYY-MM-DD, or leave empty';
    const contributionAmount =
      !deadline && contribution ? parseAmountToMinor(contribution, currency) : null;
    if (contributionAmount && !contributionAmount.ok) next.contribution = contributionAmount.error;
    setErrors(next);
    if (Object.keys(next).length > 0 || !targetAmount.ok || !savedAmount.ok) return;

    const input = {
      name: name.trim(),
      targetAmountMinor: targetAmount.value,
      currentAmountMinor: savedAmount.value,
      currency,
      deadline: deadline || null,
      priority,
      monthlyContributionMinor:
        contributionAmount?.ok && contributionAmount.value > 0 ? contributionAmount.value : null,
      linkedAccountId: source === MANUAL ? null : source,
    };
    void submit(async () => {
      await mutate((repos) =>
        id ? repos.savingsGoals.update(id, input) : repos.savingsGoals.create(input),
      );
      router.back();
    });
  };

  const confirmDelete = () => {
    if (!id) return;
    Alert.alert(
      `Delete "${name}"?`,
      'Only the goal is deleted. Your accounts and transactions are not changed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            void submit(async () => {
              await mutate((repos) => repos.savingsGoals.delete(id));
              router.dismissAll();
            }),
        },
      ],
    );
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: id ? 'Edit goal' : 'New goal' }} />
      <FormError message={formError} />
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Emergency Fund"
        error={errors.name}
        maxLength={100}
        autoFocus={!id}
      />
      <TextField
        label={`Target (${currency})`}
        value={target}
        onChangeText={setTarget}
        keyboardType="decimal-pad"
        placeholder="5000"
        error={errors.target}
      />
      <ChipSelect
        label="Track progress with"
        options={sourceOptions}
        value={source}
        onChange={setSource}
      />
      {source === MANUAL ? (
        <TextField
          label="Already saved"
          value={saved}
          onChangeText={setSaved}
          keyboardType="decimal-pad"
          error={errors.saved}
          hint="Update this as you save."
        />
      ) : null}
      <ChipSelect
        label="Target date"
        options={[
          { value: '', label: 'No deadline' },
          { value: addDays(today, 182), label: 'In 6 months' },
          { value: addDays(today, 365), label: 'In 1 year' },
          { value: addDays(today, 730), label: 'In 2 years' },
        ]}
        value={deadline}
        onChange={setDeadline}
      />
      <TextField
        label="Target date (YYYY-MM-DD, optional)"
        value={deadline}
        onChangeText={setDeadline}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        error={errors.deadline}
      />
      {!deadline ? (
        <TextField
          label="Monthly amount to save (optional)"
          value={contribution}
          onChangeText={setContribution}
          keyboardType="decimal-pad"
          error={errors.contribution}
          hint="Without a deadline or amount, Savora plans with whatever is left over each month."
        />
      ) : null}
      <ChipSelect label="Priority" options={PRIORITIES} value={priority} onChange={setPriority} />
      <Button label={saving ? 'Saving…' : 'Save goal'} onPress={save} disabled={saving} block />
      {id ? (
        <Button
          label="Delete goal"
          variant="destructive"
          onPress={confirmDelete}
          disabled={saving}
          block
        />
      ) : null}
    </FormScreen>
  );
}
