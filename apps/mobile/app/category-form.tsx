import { minorToDecimalString, parseAmountToMinor } from '@savora/finance-core';
import type { Category, CategoryType, CurrencyCode } from '@savora/finance-models';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ChipSelect } from '@/components/ChipSelect';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { StatusView } from '@/components/StatusView';
import { SwitchRow } from '@/components/SwitchRow';
import { TextField } from '@/components/TextField';
import { useFormSubmit } from '@/hooks/use-form-submit';
import { useMutation, useQuery } from '@/hooks/use-query';
import { primaryCurrency } from '@/services/local-dataset';
import { FLEXIBILITY_PRESETS, nearestFlexibilityPreset } from '@/services/plan-labels';

const TYPES: { value: CategoryType; label: string }[] = [
  { value: 'expense', label: 'Spending' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

/** Default flexibility ("some effort") for new spending categories. */
const DEFAULT_DISRUPTION_WEIGHT = 5;

export default function CategoryFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useQuery(
    async (repos) => ({
      category: id ? await repos.categories.get(id) : null,
      // Category minimums are entered in the main currency.
      currency: primaryCurrency(await repos.accounts.list()) ?? 'USD',
    }),
    [id],
  );
  if (!existing.data) {
    return (
      <StatusView
        loading={existing.status === 'loading'}
        error={existing.status === 'error' ? existing.error : null}
      />
    );
  }
  return <CategoryForm category={existing.data.category} currency={existing.data.currency} />;
}

function CategoryForm({
  category,
  currency,
}: {
  category: Category | null;
  currency: CurrencyCode;
}) {
  const id = category?.id;
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();

  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState<CategoryType>(category?.type ?? 'expense');
  const [isEssential, setIsEssential] = useState(category?.isEssential ?? false);
  const [flexibility, setFlexibility] = useState<string>(
    nearestFlexibilityPreset(category?.disruptionWeight ?? DEFAULT_DISRUPTION_WEIGHT).value,
  );
  const [minimum, setMinimum] = useState(
    category?.minimumSpendMinor != null
      ? minorToDecimalString(category.minimumSpendMinor, currency)
      : '',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Enter a name';
    const minimumAmount =
      type === 'expense' && minimum.trim() ? parseAmountToMinor(minimum, currency) : null;
    if (minimumAmount && !minimumAmount.ok) next.minimum = minimumAmount.error;
    else if (minimumAmount?.ok && minimumAmount.value < 0)
      next.minimum = 'Minimum cannot be negative';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const preset = FLEXIBILITY_PRESETS.find((p) => p.value === flexibility);
    // Keep a stored custom weight unless the user picked a different preset.
    const unchangedPreset =
      category && nearestFlexibilityPreset(category.disruptionWeight).value === flexibility;
    const input = {
      name: name.trim(),
      type,
      isEssential: type === 'expense' && isEssential,
      minimumSpendMinor: minimumAmount?.ok ? minimumAmount.value : null,
      disruptionWeight:
        type !== 'expense'
          ? 0
          : unchangedPreset
            ? category.disruptionWeight
            : (preset?.weight ?? DEFAULT_DISRUPTION_WEIGHT),
    };
    void submit(async () => {
      await mutate((repos) =>
        id ? repos.categories.update(id, input) : repos.categories.create(input),
      );
      router.back();
    });
  };

  const confirmDelete = () => {
    if (!id) return;
    Alert.alert(`Delete "${name}"?`, 'Transactions in this category will become uncategorized.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void submit(async () => {
            await mutate((repos) => repos.categories.delete(id));
            router.back();
          }),
      },
    ]);
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: id ? 'Edit category' : 'New category' }} />
      <FormError message={formError} />
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        error={errors.name}
        maxLength={60}
        autoFocus={!id}
      />
      <ChipSelect label="Kind" options={TYPES} value={type} onChange={setType} />
      {type === 'expense' ? (
        <>
          <Card>
            <SwitchRow
              label="Essential"
              description="Essential spending (rent, utilities) is not suggested for cuts unless you set a minimum below."
              value={isEssential}
              onValueChange={setIsEssential}
            />
          </Card>
          <ChipSelect
            label="How hard is this to cut back?"
            options={FLEXIBILITY_PRESETS.map(({ value, label }) => ({ value, label }))}
            value={flexibility}
            onChange={setFlexibility}
          />
          <TextField
            label={`Minimum monthly spend (${currency}, optional)`}
            value={minimum}
            onChangeText={setMinimum}
            keyboardType="decimal-pad"
            error={errors.minimum}
            hint={
              isEssential
                ? 'Setting a minimum lets plans trim this essential category, never below this amount.'
                : 'Plans will never suggest spending less than this per month.'
            }
          />
        </>
      ) : null}
      <Button label={saving ? 'Saving…' : 'Save category'} onPress={save} disabled={saving} block />
      {id ? (
        <Button
          label="Delete category"
          variant="destructive"
          onPress={confirmDelete}
          disabled={saving}
          block
        />
      ) : null}
    </FormScreen>
  );
}
