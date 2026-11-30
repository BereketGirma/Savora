import type { Category, CategoryType } from '@savora/finance-models';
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

const TYPES: { value: CategoryType; label: string }[] = [
  { value: 'expense', label: 'Spending' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

/** Default flexibility for new categories; tuned per category in the savings optimization phase. */
const DEFAULT_DISRUPTION_WEIGHT = 5;

export default function CategoryFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useQuery(
    (repos) => (id ? repos.categories.get(id) : Promise.resolve(null)),
    [id],
  );
  if (id && !existing.data) {
    return (
      <StatusView
        loading={existing.status === 'loading'}
        error={existing.status === 'error' ? existing.error : null}
      />
    );
  }
  return <CategoryForm category={existing.data ?? null} />;
}

function CategoryForm({ category }: { category: Category | null }) {
  const id = category?.id;
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();

  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState<CategoryType>(category?.type ?? 'expense');
  const [isEssential, setIsEssential] = useState(category?.isEssential ?? false);
  const [nameError, setNameError] = useState<string | null>(null);

  const save = () => {
    if (!name.trim()) {
      setNameError('Enter a name');
      return;
    }
    setNameError(null);
    const input = {
      name: name.trim(),
      type,
      isEssential: type === 'expense' && isEssential,
      minimumSpendMinor: category?.minimumSpendMinor ?? null,
      disruptionWeight:
        category?.disruptionWeight ?? (type === 'expense' ? DEFAULT_DISRUPTION_WEIGHT : 0),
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
        error={nameError}
        maxLength={60}
        autoFocus={!id}
      />
      <ChipSelect label="Kind" options={TYPES} value={type} onChange={setType} />
      {type === 'expense' ? (
        <Card>
          <SwitchRow
            label="Essential"
            description="Essential spending (rent, utilities) is never suggested for cuts."
            value={isEssential}
            onValueChange={setIsEssential}
          />
        </Card>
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
