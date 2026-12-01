import type {
  CurrencyCode,
  IsoDate,
  MinorUnits,
  RecurrenceFrequency,
  Transaction,
} from '@savora/finance-models';
import { roundDiv } from './integer-math';
import { merchantKey } from './merchant';

/**
 * Recurring payment detection.
 *
 * Transactions are grouped by normalized merchant and direction (money in vs out). A group is a
 * recurring candidate when its intervals match a known frequency and its amounts are consistent:
 *
 *   interval consistency  share of gaps within that frequency's tolerance
 *   amount consistency    share of amounts within ±10% of the median amount
 *   history               more occurrences = more confidence (saturates at 6)
 *   confidence = 0.5 · interval + 0.3 · amount + 0.2 · history
 *
 * Candidates below {@link MIN_RECURRING_CONFIDENCE}, or whose next date is long overdue (the
 * payment seems to have stopped), are dropped. Everything is deterministic. Detection only
 * *suggests*: the user confirms or dismisses, and nothing assumes a recurring payment is
 * unnecessary.
 */

interface FrequencyRule {
  frequency: RecurrenceFrequency;
  /** Typical gap in days, and allowed deviation. */
  days: number;
  toleranceDays: number;
  /** Minimum occurrences needed to call it recurring. */
  minOccurrences: number;
}

const RULES: readonly FrequencyRule[] = [
  { frequency: 'weekly', days: 7, toleranceDays: 1, minOccurrences: 4 },
  { frequency: 'biweekly', days: 14, toleranceDays: 2, minOccurrences: 3 },
  { frequency: 'monthly', days: 30.44, toleranceDays: 4, minOccurrences: 3 },
  { frequency: 'quarterly', days: 91.31, toleranceDays: 7, minOccurrences: 3 },
  { frequency: 'yearly', days: 365.25, toleranceDays: 12, minOccurrences: 2 },
];

export const MIN_RECURRING_CONFIDENCE = 0.6;
const AMOUNT_TOLERANCE = 0.1;

export interface RecurringCandidate {
  /** Normalized merchant + direction; stable across detections. */
  detectionKey: string;
  /** Display name: the most recent description in the group. */
  merchant: string;
  accountId: string | null;
  categoryId: string | null;
  /** Median amount, signed like transactions (negative for bills). */
  expectedAmountMinor: MinorUnits;
  currency: CurrencyCode;
  frequency: RecurrenceFrequency;
  lastDate: IsoDate;
  nextExpectedDate: IsoDate;
  occurrences: number;
  /** In [0, 1], rounded to two decimals. */
  confidence: number;
}

function dayNumber(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function fromDayNumber(day: number): IsoDate {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** Adds calendar months, clamping to the month's last day (Jan 31 + 1 month → Feb 28). */
function addCalendarMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

export function nextOccurrence(lastDate: IsoDate, frequency: RecurrenceFrequency): IsoDate {
  switch (frequency) {
    case 'weekly':
      return fromDayNumber(dayNumber(lastDate) + 7);
    case 'biweekly':
      return fromDayNumber(dayNumber(lastDate) + 14);
    case 'monthly':
      return addCalendarMonths(lastDate, 1);
    case 'quarterly':
      return addCalendarMonths(lastDate, 3);
    case 'yearly':
      return addCalendarMonths(lastDate, 12);
  }
}

/** Lower median for integers, so the result is always an actual observed amount. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)]!;
}

function mostCommon(values: readonly (string | null)[]): string | null {
  const counts = new Map<string | null, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount || (count === bestCount && (value ?? '') < (best ?? ''))) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

type DetectableTransaction = Pick<
  Transaction,
  | 'date'
  | 'description'
  | 'amountMinor'
  | 'currency'
  | 'accountId'
  | 'categoryId'
  | 'transferGroupId'
>;

/**
 * Finds recurring payments and income in transaction history. `today` is used to drop patterns
 * that appear to have stopped (next date more than one full interval overdue).
 */
export function detectRecurring(
  transactions: readonly DetectableTransaction[],
  today: IsoDate,
): RecurringCandidate[] {
  const groups = new Map<string, DetectableTransaction[]>();
  for (const t of transactions) {
    if (t.transferGroupId !== null) continue;
    const key = merchantKey(t.description);
    if (!key) continue;
    const detectionKey = `${key}|${t.amountMinor < 0 ? 'out' : 'in'}|${t.currency}`;
    const group = groups.get(detectionKey) ?? [];
    group.push(t);
    groups.set(detectionKey, group);
  }

  const todayNumber = dayNumber(today);
  const candidates: RecurringCandidate[] = [];

  for (const [detectionKey, group] of groups) {
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    // Several charges on one day (e.g. split payments) count as one occurrence.
    const byDay = new Map<IsoDate, DetectableTransaction[]>();
    for (const t of sorted) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t]);
    const dates = [...byDay.keys()];
    if (dates.length < 2) continue;

    const gaps = dates.slice(1).map((date, i) => dayNumber(date) - dayNumber(dates[i]!));
    const medianGap = median(gaps);
    const rule = RULES.find((r) => Math.abs(medianGap - r.days) <= r.toleranceDays);
    if (!rule || dates.length < rule.minOccurrences) continue;

    const intervalScore =
      gaps.filter((gap) => Math.abs(gap - rule.days) <= rule.toleranceDays).length / gaps.length;
    const amounts = dates.map((date) =>
      byDay.get(date)!.reduce((sum, t) => sum + t.amountMinor, 0),
    );
    const typical = median(amounts);
    const amountScore =
      amounts.filter((amount) => Math.abs(amount - typical) <= Math.abs(typical) * AMOUNT_TOLERANCE)
        .length / amounts.length;
    const historyScore = Math.min(1, dates.length / 6);
    const confidence =
      Math.round((0.5 * intervalScore + 0.3 * amountScore + 0.2 * historyScore) * 100) / 100;
    if (confidence < MIN_RECURRING_CONFIDENCE) continue;

    const lastDate = dates[dates.length - 1]!;
    const nextExpectedDate = nextOccurrence(lastDate, rule.frequency);
    // More than a full interval past the expected date: the payment has probably stopped.
    if (todayNumber - dayNumber(nextExpectedDate) > rule.days + rule.toleranceDays) continue;

    const latest = sorted[sorted.length - 1]!;
    candidates.push({
      detectionKey,
      merchant: latest.description,
      accountId: mostCommon(sorted.map((t) => t.accountId)),
      categoryId: mostCommon(sorted.map((t) => t.categoryId)),
      expectedAmountMinor: typical,
      currency: latest.currency,
      frequency: rule.frequency,
      lastDate,
      nextExpectedDate,
      occurrences: dates.length,
      confidence,
    });
  }

  return candidates.sort(
    (a, b) =>
      a.nextExpectedDate.localeCompare(b.nextExpectedDate) ||
      a.detectionKey.localeCompare(b.detectionKey),
  );
}

/** Rough monthly cost of a recurring payment, for totals (yearly ÷ 12, weekly × 52 ÷ 12, …). */
export function monthlyEquivalentMinor(
  amountMinor: MinorUnits,
  frequency: RecurrenceFrequency,
): MinorUnits {
  const perYear: Record<RecurrenceFrequency, number> = {
    weekly: 52,
    biweekly: 26,
    monthly: 12,
    quarterly: 4,
    yearly: 1,
  };
  return roundDiv(amountMinor * perYear[frequency], 12);
}
