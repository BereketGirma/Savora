import type { CurrencyCode, IsoMonth } from '@savora/finance-models';
import type { GoalPlan } from './goal-plan';
import { formatMoney } from './money';
import type { FloorReason } from './optimizer';

const MONTH_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatMonthName(month: IsoMonth): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return MONTH_FORMAT.format(new Date(Date.UTC(y, m - 1, 1)));
}

const FLOOR_EXPLANATION: Record<FloorReason, string> = {
  essential: 'marked essential',
  protected: 'protected in this plan',
  minimum_spend: 'at its minimum monthly spend',
  max_cut: 'at the largest cut this plan allows',
};

/**
 * Plain-language explanation of a goal plan, built only from the plan's numbers. This is the
 * "explainable" layer: every sentence traces back to a deterministic calculation. Estimates are
 * worded as estimates; nothing implies savings have already happened.
 */
export function explainGoalPlan(
  plan: GoalPlan,
  currency: CurrencyCode,
  categoryName: (categoryId: string) => string,
): string[] {
  const money = (amount: number) => formatMoney(amount, currency);
  const lines: string[] = [];

  if (plan.status === 'complete') return ['You have already saved the full target. Nice work.'];

  if (plan.targetBasis === 'deadline') {
    lines.push(
      plan.deadlineTooSoon
        ? `The deadline is this month or has passed, so the remaining ${money(plan.remainingMinor)} would be needed right away.`
        : `To save the remaining ${money(plan.remainingMinor)} in ${plan.monthsUntilDeadline} monthly contribution${plan.monthsUntilDeadline === 1 ? '' : 's'}, you need about ${money(plan.targetMonthlyMinor)} per month.`,
    );
  } else if (plan.targetBasis === 'chosen_contribution') {
    lines.push(`You chose to save ${money(plan.targetMonthlyMinor)} per month.`);
  }

  lines.push(
    plan.surplusMinor >= 0
      ? `In a typical recent month, ${money(plan.surplusMinor)} is left after expenses.`
      : `In a typical recent month, expenses exceed income by ${money(-plan.surplusMinor)}.`,
  );

  switch (plan.status) {
    case 'no_surplus':
      lines.push(
        'Without a monthly surplus, this goal cannot be funded yet. Adding a deadline lets Savora look for spending changes.',
      );
      break;
    case 'on_track':
      lines.push('That already covers this goal, so no spending changes are needed.');
      break;
    case 'needs_changes': {
      lines.push(
        `Closing the ${money(plan.plan.requiredReductionMinor)} gap needs these estimated monthly changes:`,
      );
      for (const adjustment of plan.plan.adjustments.filter((a) => a.reductionMinor > 0)) {
        lines.push(
          `• ${categoryName(adjustment.categoryId)}: ${money(adjustment.currentMinor)} → ${money(adjustment.proposedMinor)} (−${money(adjustment.reductionMinor)})`,
        );
      }
      break;
    }
    case 'out_of_reach': {
      const alt = plan.alternatives!;
      lines.push(
        `Even with the largest reductions this plan allows, about ${money(alt.maxMonthlySavingsMinor)} per month can be saved, which is not enough.`,
      );
      const limited = plan.plan.adjustments.filter((a) => a.reductionMinor === 0).slice(0, 3);
      if (limited.length > 0) {
        lines.push(
          `Some categories were left unchanged: ${limited.map((a) => `${categoryName(a.categoryId)} (${FLOOR_EXPLANATION[a.floorReason]})`).join(', ')}.`,
        );
      }
      lines.push('Realistic options:');
      if (alt.completionAtMaxSavings) {
        lines.push(`• Move the deadline to ${formatMonthName(alt.completionAtMaxSavings)}.`);
      }
      if (alt.achievableByDeadlineMinor !== null) {
        lines.push(
          `• Lower the target to about ${money(alt.achievableByDeadlineMinor)} by the current deadline.`,
        );
      }
      if (alt.extraMonthlyIncomeNeededMinor > 0) {
        lines.push(
          `• Find about ${money(alt.extraMonthlyIncomeNeededMinor)} more income per month.`,
        );
      }
      lines.push('• Allow larger cuts by switching strategy or adjusting category minimums.');
      break;
    }
  }

  if (plan.projectedCompletion && plan.status !== 'out_of_reach') {
    lines.push(
      `At ${money(plan.plannedMonthlySavingsMinor)} per month, the goal would be reached around ${formatMonthName(plan.projectedCompletion)}.`,
    );
  }
  return lines;
}
