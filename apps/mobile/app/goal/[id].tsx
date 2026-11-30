import {
  type BaselineAdjustments,
  type CustomRules,
  parseAmountToMinor,
  type PlanStrategy,
} from '@savora/finance-core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ChipSelect } from '@/components/ChipSelect';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { GoalProgressCard } from '@/components/GoalProgressCard';
import { PlanCard } from '@/components/goals/PlanCard';
import { SavedPlanCard } from '@/components/goals/SavedPlanCard';
import { StrategyComparison } from '@/components/goals/StrategyComparison';
import { SectionHeader } from '@/components/SectionHeader';
import { StatusView } from '@/components/StatusView';
import { SwitchRow } from '@/components/SwitchRow';
import { TextField } from '@/components/TextField';
import { useFormSubmit } from '@/hooks/use-form-submit';
import { useMutation, useQuery } from '@/hooks/use-query';
import { formatIsoDate, todayIsoDate } from '@/services/dates';
import {
  buildGoalsOverview,
  compareStrategies,
  elapsedMonthShare,
  loadPlanningData,
  type PlanningData,
  savedPlanAdherence,
  savePlanInputFrom,
} from '@/services/goal-planning';
import { STRATEGY_DESCRIPTIONS, STRATEGY_LABELS } from '@/services/plan-labels';

const STRATEGIES: PlanStrategy[] = ['comfort_first', 'balanced', 'fastest', 'custom'];
const CUT_LIMITS = ['10', '20', '30', '50'] as const;
const NONE = 'none';

export default function GoalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const today = todayIsoDate();
  const data = useQuery((repos) => loadPlanningData(repos, today), [today]);
  if (!data.data) {
    return (
      <StatusView
        loading={data.status === 'loading'}
        error={data.status === 'error' ? data.error : null}
      />
    );
  }
  return <GoalDetail data={data.data} goalId={id} today={today} />;
}

function GoalDetail({
  data,
  goalId,
  today,
}: {
  data: PlanningData;
  goalId: string;
  today: string;
}) {
  const [strategy, setStrategy] = useState<PlanStrategy>('balanced');
  const [protectedIds, setProtectedIds] = useState<string[]>([]);
  const [maxCut, setMaxCut] = useState<(typeof CUT_LIMITS)[number]>('50');
  const [incomeChange, setIncomeChange] = useState('');
  const [whatIfCategory, setWhatIfCategory] = useState<string>(NONE);
  const [categoryChange, setCategoryChange] = useState('');
  const mutate = useMutation();
  const { saving, formError, submit } = useFormSubmit();

  const currency = data.currency ?? 'USD';
  const categoryName = (id: string) =>
    data.categories.find((c) => c.id === id)?.name ?? 'Uncategorized';

  // Unparseable what-if text is ignored rather than guessed; the field shows the problem.
  const income = incomeChange ? parseAmountToMinor(incomeChange, currency) : null;
  const categoryDelta =
    whatIfCategory !== NONE && categoryChange ? parseAmountToMinor(categoryChange, currency) : null;
  const whatIf: BaselineAdjustments | undefined =
    income?.ok || categoryDelta?.ok
      ? {
          incomeDeltaMinor: income?.ok ? income.value : 0,
          categoryDeltasMinor: categoryDelta?.ok ? { [whatIfCategory]: categoryDelta.value } : {},
        }
      : undefined;
  const custom: CustomRules = { protectedCategoryIds: protectedIds, maxCutPercent: Number(maxCut) };

  const item = useMemo(
    () =>
      buildGoalsOverview(data, today, { strategy, whatIf, custom }).items.find(
        (i) => i.goal.id === goalId,
      ),
    // `whatIf` and `custom` are rebuilt every render; their inputs are listed instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data,
      today,
      strategy,
      goalId,
      incomeChange,
      categoryChange,
      whatIfCategory,
      protectedIds,
      maxCut,
    ],
  );
  const comparison = useMemo(
    () => compareStrategies(data, goalId, today, whatIf),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, goalId, today, incomeChange, categoryChange, whatIfCategory],
  );

  if (!item) {
    return (
      <FormScreen>
        <AppText>This goal no longer exists.</AppText>
      </FormScreen>
    );
  }
  const { goal, progress, plan } = item;
  const adherence = savedPlanAdherence(data, goal.id, today);
  const flexibleCategories = (data.baseline?.categories ?? [])
    .map((c) => data.categories.find((cat) => cat.id === c.categoryId))
    .filter((c) => c !== undefined && c.type === 'expense');

  return (
    <FormScreen>
      <Stack.Screen options={{ title: goal.name }} />
      <GoalProgressCard
        name={goal.name}
        currency={goal.currency}
        progress={progress}
        deadlineLabel={goal.deadline ? formatIsoDate(goal.deadline) : undefined}
      />
      <Button
        label="Edit goal"
        variant="secondary"
        onPress={() => router.push({ pathname: '/goal-form', params: { id: goal.id } })}
      />

      {!plan ? (
        <Card>
          <AppText color="textSecondary">
            {goal.currency !== data.currency
              ? `Plans are available for ${data.currency ?? 'your main currency'} goals only.`
              : 'Savora needs some spending history to build a plan. Add transactions or import a CSV.'}
          </AppText>
        </Card>
      ) : (
        <>
          <ChipSelect
            label="Strategy"
            options={STRATEGIES.map((value) => ({ value, label: STRATEGY_LABELS[value] }))}
            value={strategy}
            onChange={setStrategy}
          />
          <AppText variant="caption" color="textMuted">
            {STRATEGY_DESCRIPTIONS[strategy]}
          </AppText>

          {strategy === 'custom' ? (
            <Card>
              <ChipSelect
                label="Largest cut per category"
                options={CUT_LIMITS.map((value) => ({ value, label: `${value}%` }))}
                value={maxCut}
                onChange={setMaxCut}
              />
              {flexibleCategories.map((category) => (
                <SwitchRow
                  key={category!.id}
                  label={`Don't touch ${category!.name}`}
                  value={protectedIds.includes(category!.id)}
                  onValueChange={(on) =>
                    setProtectedIds((ids) =>
                      on ? [...ids, category!.id] : ids.filter((i) => i !== category!.id),
                    )
                  }
                />
              ))}
            </Card>
          ) : null}

          {adherence ? (
            <SavedPlanCard
              adherence={adherence}
              monthIsComplete={elapsedMonthShare(today) >= 1}
              categoryName={categoryName}
              busy={saving}
              onStop={() =>
                void submit(async () => {
                  await mutate((repos) => repos.savingsScenarios.deleteForGoal(goal.id));
                })
              }
            />
          ) : null}

          <PlanCard
            plan={plan}
            currency={currency}
            categoryName={categoryName}
            hypothetical={Boolean(whatIf)}
          />
          <FormError message={formError} />
          {plan.status === 'needs_changes' && !whatIf ? (
            <Button
              label={adherence ? 'Follow this plan instead' : 'Follow this plan'}
              accessibilityHint="Saves these spending targets so Savora can compare them with your actual spending each month"
              disabled={saving}
              onPress={() =>
                void submit(async () => {
                  await mutate((repos) =>
                    repos.savingsScenarios.saveForGoal(
                      goal.id,
                      savePlanInputFrom(goal, strategy, plan),
                    ),
                  );
                })
              }
            />
          ) : null}

          {comparison.length > 0 ? (
            <>
              <SectionHeader title="Compare strategies" />
              <StrategyComparison rows={comparison} currency={currency} />
            </>
          ) : null}

          <SectionHeader title="What if…" caption="Try changes without affecting your real data" />
          <Card>
            <TextField
              label="Monthly income change"
              value={incomeChange}
              onChangeText={setIncomeChange}
              keyboardType="numbers-and-punctuation"
              placeholder="e.g. -300 or 200"
              error={income && !income.ok ? income.error : null}
            />
            <ChipSelect
              label="Spending change in"
              options={[
                { value: NONE, label: 'None' },
                ...data.categories
                  .filter((c) => c.type === 'expense')
                  .map((c) => ({ value: c.id, label: c.name })),
              ]}
              value={whatIfCategory}
              onChange={setWhatIfCategory}
            />
            {whatIfCategory !== NONE ? (
              <TextField
                label={`Monthly change in ${categoryName(whatIfCategory)}`}
                value={categoryChange}
                onChangeText={setCategoryChange}
                keyboardType="numbers-and-punctuation"
                placeholder="e.g. 100 for a rent increase"
                error={categoryDelta && !categoryDelta.ok ? categoryDelta.error : null}
              />
            ) : null}
          </Card>
        </>
      )}
    </FormScreen>
  );
}
