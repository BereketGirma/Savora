import {
  detectDuplicates,
  DUPLICATE_DATE_TOLERANCE_DAYS,
  type DuplicateStatus,
  merchantKey,
} from '@savora/finance-core';
import type { ImportDraftInput, Repositories } from '@savora/finance-db';
import { applyMapping, type TransactionDraft } from '@savora/finance-import';
import type { CsvColumnMapping, CurrencyCode, Transaction } from '@savora/finance-models';
import { addDays } from './dates';

export interface ReviewRow {
  lineNumber: number;
  draft: TransactionDraft;
  duplicate: DuplicateStatus;
  duplicateReason: string | null;
  /** Suggested from the user's own past categorizations of the same merchant. */
  suggestedCategoryId: string | null;
  /** Default decision: likely duplicates start excluded, everything else included. */
  include: boolean;
}

export interface ImportReview {
  rows: ReviewRow[];
  invalid: { lineNumber: number; errors: string[] }[];
  skipped: { lineNumber: number; reason: string }[];
}

export type CategoryHistory = readonly { description: string; categoryId: string }[];

/** Maps merchant keys to the category the user most recently chose for them. */
export function buildCategorySuggester(
  history: CategoryHistory,
): (description: string) => string | null {
  const byMerchant = new Map<string, string>();
  for (const entry of history) {
    const key = merchantKey(entry.description);
    // History is newest first; keep the most recent choice.
    if (key && !byMerchant.has(key)) byMerchant.set(key, entry.categoryId);
  }
  return (description) => byMerchant.get(merchantKey(description)) ?? null;
}

/**
 * Pure step: turns parsed rows into a reviewable import. Nothing is written to the database.
 * `existing` should contain the account's transactions around the file's date range.
 */
export function buildImportReview(input: {
  rows: readonly { lineNumber: number; fields: string[] }[];
  mapping: CsvColumnMapping;
  currency: CurrencyCode;
  accountId: string;
  existing: readonly Transaction[];
  categoryHistory: CategoryHistory;
}): ImportReview {
  const parsed = applyMapping(input.rows, input.mapping, input.currency);
  const invalid: ImportReview['invalid'] = [];
  const skipped: ImportReview['skipped'] = [];
  const valid: { lineNumber: number; draft: TransactionDraft }[] = [];
  for (const row of parsed) {
    if (row.status === 'valid') valid.push(row);
    else if (row.status === 'invalid')
      invalid.push({ lineNumber: row.lineNumber, errors: row.errors });
    else skipped.push({ lineNumber: row.lineNumber, reason: row.reason });
  }

  const duplicates = detectDuplicates(
    valid.map(({ draft }) => ({ ...draft, accountId: input.accountId })),
    input.existing,
  );
  const suggest = buildCategorySuggester(input.categoryHistory);

  const rows = valid.map(({ lineNumber, draft }, i): ReviewRow => {
    const duplicate = duplicates[i]!;
    return {
      lineNumber,
      draft,
      duplicate: duplicate.status,
      duplicateReason: duplicate.reason,
      suggestedCategoryId: suggest(draft.description),
      include: duplicate.status !== 'likely',
    };
  });
  return { rows, invalid, skipped };
}

/** Loads the context `buildImportReview` needs for an account and a set of parsed rows. */
export async function loadReviewContext(
  repos: Repositories,
  accountId: string,
  dates: readonly string[],
): Promise<{ existing: Transaction[]; categoryHistory: CategoryHistory }> {
  const sorted = [...dates].sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const [existing, categoryHistory] = await Promise.all([
    first && last
      ? repos.transactions.listForAccountInRange(
          accountId,
          addDays(first, -DUPLICATE_DATE_TOLERANCE_DAYS),
          addDays(last, DUPLICATE_DATE_TOLERANCE_DAYS),
        )
      : Promise.resolve([]),
    repos.transactions.recentCategorized(),
  ]);
  return { existing, categoryHistory };
}

export function selectedDrafts(rows: readonly ReviewRow[]): ImportDraftInput[] {
  return rows
    .filter((row) => row.include)
    .map((row) => ({ ...row.draft, categoryId: row.suggestedCategoryId }));
}
