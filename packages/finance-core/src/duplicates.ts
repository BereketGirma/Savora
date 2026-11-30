import type { IsoDate, MinorUnits } from '@savora/finance-models';
import { merchantKey } from './merchant';

export interface DuplicateCheckEntry {
  accountId: string;
  date: IsoDate;
  amountMinor: MinorUnits;
  description: string;
  externalTransactionId: string | null;
}

export interface ExistingEntry extends DuplicateCheckEntry {
  id: string;
}

/**
 * - `likely`: almost certainly already recorded (same bank ID, or same account/date/amount/merchant).
 * - `possible`: similar enough that the user should decide (e.g. same amount a day apart, or the
 *   same purchase twice in one file, which can be legitimate).
 * - `unique`: no match found.
 */
export type DuplicateStatus = 'likely' | 'possible' | 'unique';

export interface DuplicateResult {
  status: DuplicateStatus;
  /** The existing transaction this candidate matched, if any. */
  matchedId: string | null;
  reason: string | null;
}

/** Days a posting date may drift between exports (weekends, pending → posted). */
export const DUPLICATE_DATE_TOLERANCE_DAYS = 3;

function dayNumber(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

/**
 * Classifies each candidate against existing transactions and earlier candidates in the same
 * batch. Each existing transaction can match at most one candidate, so importing a file with two
 * identical $4.50 coffees against a database holding one flags only the first as a duplicate.
 * Deterministic: the result depends only on the inputs and their order.
 */
export function detectDuplicates(
  candidates: readonly DuplicateCheckEntry[],
  existing: readonly ExistingEntry[],
): DuplicateResult[] {
  const results: DuplicateResult[] = candidates.map(() => ({
    status: 'unique',
    matchedId: null,
    reason: null,
  }));
  const used = new Set<string>();
  const existingKeys = existing.map((e) => ({
    entry: e,
    key: merchantKey(e.description),
    day: dayNumber(e.date),
  }));
  const candidateKeys = candidates.map((c) => ({
    key: merchantKey(c.description),
    day: dayNumber(c.date),
  }));

  type Rule = {
    status: DuplicateStatus;
    reason: string;
    matches: (c: DuplicateCheckEntry, i: number, e: (typeof existingKeys)[number]) => boolean;
  };
  const rules: Rule[] = [
    {
      status: 'likely',
      reason: 'Same bank transaction ID',
      matches: (c, _i, e) =>
        c.externalTransactionId !== null &&
        c.externalTransactionId === e.entry.externalTransactionId,
    },
    {
      status: 'likely',
      reason: 'Same date, amount, and merchant',
      matches: (c, i, e) => c.date === e.entry.date && candidateKeys[i]!.key === e.key,
    },
    {
      status: 'possible',
      reason: 'Same amount and merchant within a few days',
      matches: (_c, i, e) =>
        candidateKeys[i]!.key === e.key &&
        Math.abs(candidateKeys[i]!.day - e.day) <= DUPLICATE_DATE_TOLERANCE_DAYS,
    },
    {
      status: 'possible',
      reason: 'Same date and amount',
      matches: (c, _i, e) => c.date === e.entry.date,
    },
  ];

  // Strongest rules claim matches first across the whole batch.
  for (const rule of rules) {
    candidates.forEach((candidate, i) => {
      if (results[i]!.status !== 'unique') return;
      const match = existingKeys.find(
        (e) =>
          !used.has(e.entry.id) &&
          e.entry.accountId === candidate.accountId &&
          e.entry.amountMinor === candidate.amountMinor &&
          rule.matches(candidate, i, e),
      );
      if (match) {
        used.add(match.entry.id);
        results[i] = { status: rule.status, matchedId: match.entry.id, reason: rule.reason };
      }
    });
  }

  // Repeats inside the batch itself are flagged for review but never auto-skipped.
  const seen = new Set<string>();
  candidates.forEach((candidate, i) => {
    const signature = `${candidate.accountId}|${candidate.date}|${candidate.amountMinor}|${candidateKeys[i]!.key}`;
    if (seen.has(signature) && results[i]!.status === 'unique') {
      results[i] = { status: 'possible', matchedId: null, reason: 'Repeated within this file' };
    }
    seen.add(signature);
  });

  return results;
}
