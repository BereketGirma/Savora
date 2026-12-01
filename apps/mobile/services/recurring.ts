import {
  detectRecurring,
  monthlyEquivalentMinor,
  type RecurringCandidate,
} from '@savora/finance-core';
import type { RecurringDecisionInput, Repositories } from '@savora/finance-db';
import type { IsoDate, RecurringPayment } from '@savora/finance-models';
import { addDays } from './dates';

/** History scanned for patterns: enough to see yearly payments twice. */
export const RECURRING_LOOKBACK_DAYS = 400;

export interface RecurringItem {
  detectionKey: string;
  merchant: string;
  accountId: string | null;
  categoryId: string | null;
  expectedAmountMinor: number;
  currency: string;
  frequency: RecurringCandidate['frequency'];
  nextExpectedDate: IsoDate | null;
  confidence: number;
  status: RecurringPayment['status'];
  /** Stored decision id, if the user decided. */
  decisionId: string | null;
  /** False when a confirmed payment no longer shows up in recent transactions. */
  stillDetected: boolean;
}

export interface RecurringOverview {
  confirmed: RecurringItem[];
  suggested: RecurringItem[];
  dismissed: RecurringItem[];
}

export function decisionInputFrom(item: RecurringItem): RecurringDecisionInput {
  return {
    detectionKey: item.detectionKey,
    merchant: item.merchant,
    accountId: item.accountId,
    categoryId: item.categoryId,
    expectedAmountMinor: item.expectedAmountMinor,
    currency: item.currency,
    frequency: item.frequency,
    nextExpectedDate: item.nextExpectedDate,
    confidence: item.confidence,
  };
}

/**
 * Combines fresh detections with stored decisions. A confirmed payment shows its latest detected
 * amount and date (the stored copy is a fallback), dismissed patterns stay hidden, and anything
 * detected without a decision is a suggestion.
 */
export function mergeRecurring(
  candidates: readonly RecurringCandidate[],
  decisions: readonly RecurringPayment[],
): RecurringOverview {
  const byKey = new Map(decisions.filter((d) => d.detectionKey).map((d) => [d.detectionKey!, d]));
  const detectedKeys = new Set(candidates.map((c) => c.detectionKey));
  const overview: RecurringOverview = { confirmed: [], suggested: [], dismissed: [] };

  for (const candidate of candidates) {
    const decision = byKey.get(candidate.detectionKey);
    const item: RecurringItem = {
      ...candidate,
      status: decision?.status ?? 'suggested',
      decisionId: decision?.id ?? null,
      stillDetected: true,
      // The user's category choice wins over the detected one.
      categoryId: decision?.categoryId ?? candidate.categoryId,
    };
    overview[
      item.status === 'confirmed'
        ? 'confirmed'
        : item.status === 'dismissed'
          ? 'dismissed'
          : 'suggested'
    ].push(item);
  }
  for (const decision of decisions) {
    if (!decision.detectionKey || detectedKeys.has(decision.detectionKey)) continue;
    const item: RecurringItem = {
      detectionKey: decision.detectionKey,
      merchant: decision.merchant,
      accountId: decision.accountId,
      categoryId: decision.categoryId,
      expectedAmountMinor: decision.expectedAmountMinor,
      currency: decision.currency,
      frequency: decision.frequency,
      nextExpectedDate: decision.nextExpectedDate,
      confidence: decision.confidence,
      status: decision.status,
      decisionId: decision.id,
      stillDetected: false,
    };
    if (decision.status === 'confirmed') overview.confirmed.push(item);
    else if (decision.status === 'dismissed') overview.dismissed.push(item);
  }

  const byDate = (a: RecurringItem, b: RecurringItem) =>
    (a.nextExpectedDate ?? '9999').localeCompare(b.nextExpectedDate ?? '9999') ||
    a.merchant.localeCompare(b.merchant);
  overview.confirmed.sort(byDate);
  overview.suggested.sort(byDate);
  overview.dismissed.sort(byDate);
  return overview;
}

/** Confirmed payments due within `days` of today (inclusive), soonest first. */
export function upcomingPayments(
  overview: RecurringOverview,
  today: IsoDate,
  days = 14,
): RecurringItem[] {
  const until = addDays(today, days);
  return overview.confirmed.filter(
    (item) =>
      item.nextExpectedDate !== null &&
      item.nextExpectedDate >= today &&
      item.nextExpectedDate <= until,
  );
}

/** Monthly cost of confirmed outgoing payments in one currency. */
export function confirmedMonthlyOutflowMinor(
  overview: RecurringOverview,
  currency: string,
): number {
  return overview.confirmed
    .filter((item) => item.currency === currency && item.expectedAmountMinor < 0)
    .reduce(
      (sum, item) => sum - monthlyEquivalentMinor(item.expectedAmountMinor, item.frequency),
      0,
    );
}

export async function loadRecurring(
  repos: Repositories,
  today: IsoDate,
): Promise<RecurringOverview> {
  const [transactions, decisions] = await Promise.all([
    repos.transactions.listInRange(addDays(today, -RECURRING_LOOKBACK_DAYS), today),
    repos.recurringPayments.list(),
  ]);
  return mergeRecurring(detectRecurring(transactions, today), decisions);
}
