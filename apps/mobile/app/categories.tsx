import type { Category, CategoryType } from '@savora/finance-models';
import { router } from 'expo-router';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { FormScreen } from '@/components/FormScreen';
import { ListRow } from '@/components/ListRow';
import { SectionHeader } from '@/components/SectionHeader';
import { StatusView } from '@/components/StatusView';
import { useQuery } from '@/hooks/use-query';

const SECTIONS: { type: CategoryType; title: string }[] = [
  { type: 'expense', title: 'Spending' },
  { type: 'income', title: 'Income' },
  { type: 'transfer', title: 'Transfers' },
];

function describe(category: Category): string | undefined {
  if (category.type !== 'expense') return undefined;
  return category.isEssential ? 'Essential' : 'Flexible';
}

export default function CategoriesScreen() {
  const categories = useQuery((repos) => repos.categories.list(), []);

  return (
    <FormScreen>
      <AppText color="textSecondary">
        Essential categories (like rent) will be protected when Savora suggests savings adjustments.
        Flexible ones may be suggested for review.
      </AppText>
      <Button label="Add category" onPress={() => router.push('/category-form')} />
      <StatusView
        loading={categories.status === 'loading' && !categories.data}
        error={categories.status === 'error' ? categories.error : null}
      />
      {categories.data
        ? SECTIONS.map(({ type, title }) => {
            const items = categories.data!.filter((c) => c.type === type);
            if (items.length === 0) return null;
            return (
              <Card key={type} style={{ gap: 0 }}>
                <SectionHeader title={title} />
                {items.map((category, index) => (
                  <ListRow
                    key={category.id}
                    title={category.name}
                    subtitle={describe(category)}
                    divider={index > 0}
                    onPress={() =>
                      router.push({ pathname: '/category-form', params: { id: category.id } })
                    }
                  />
                ))}
              </Card>
            );
          })
        : null}
    </FormScreen>
  );
}
