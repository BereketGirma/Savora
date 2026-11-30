import { parseCsv } from '@savora/finance-import';
import type { CsvColumnMapping, Transaction } from '@savora/finance-models';
import { describe, expect, it } from 'vitest';
import { buildCategorySuggester, buildImportReview, selectedDrafts } from './import-review';

const mapping: CsvColumnMapping = {
  hasHeaderRow: true,
  dateColumn: 0,
  dateFormat: 'YMD',
  descriptionColumn: 1,
  amount: { kind: 'signed', column: 2, invert: false },
  decimalSeparator: '.',
  externalIdColumn: null,
};

const csv = [
  'Date,Description,Amount',
  '2026-11-02,POS STARBUCKS #12,-4.50',
  '2026-11-03,Fresh Market,-80.00',
  '2026-11-03,Fresh Market,-80.00',
  'not a date,Oops,-1.00',
  '2026-11-04,Balance,0.00',
].join('\n');

const existing: Transaction = {
  id: 'e1',
  accountId: 'acct',
  categoryId: null,
  date: '2026-11-02',
  description: 'Starbucks #99',
  amountMinor: -450,
  currency: 'USD',
  merchant: null,
  source: 'manual',
  externalTransactionId: null,
  transferGroupId: null,
  createdAt: '2026-11-02T00:00:00Z',
};

describe('buildImportReview', () => {
  const parsed = parseCsv(csv);
  if (!parsed.ok) throw new Error(parsed.error);
  const review = buildImportReview({
    rows: parsed.value.rows,
    mapping,
    currency: 'USD',
    accountId: 'acct',
    existing: [existing],
    categoryHistory: [{ description: 'FRESH MARKET #4', categoryId: 'groceries' }],
  });

  it('separates valid, invalid, and skipped rows', () => {
    expect(review.rows.map((r) => r.lineNumber)).toEqual([2, 3, 4]);
    expect(review.invalid).toEqual([{ lineNumber: 5, errors: ['Unrecognized date "not a date"'] }]);
    expect(review.skipped).toEqual([{ lineNumber: 6, reason: 'Zero amount' }]);
  });

  it('excludes likely duplicates by default and flags in-file repeats for review', () => {
    expect(review.rows.map((r) => [r.duplicate, r.include])).toEqual([
      ['likely', false],
      ['unique', true],
      ['possible', true],
    ]);
  });

  it('suggests categories from past choices for the same merchant', () => {
    expect(review.rows.map((r) => r.suggestedCategoryId)).toEqual([null, 'groceries', 'groceries']);
  });

  it('returns only included rows as drafts with their suggested category', () => {
    expect(selectedDrafts(review.rows)).toEqual([
      {
        date: '2026-11-03',
        description: 'Fresh Market',
        amountMinor: -8_000,
        externalTransactionId: null,
        categoryId: 'groceries',
      },
      {
        date: '2026-11-03',
        description: 'Fresh Market',
        amountMinor: -8_000,
        externalTransactionId: null,
        categoryId: 'groceries',
      },
    ]);
  });
});

describe('buildCategorySuggester', () => {
  it('prefers the most recent categorization', () => {
    const suggest = buildCategorySuggester([
      { description: 'Netflix.com', categoryId: 'subscriptions' },
      { description: 'NETFLIX.COM 866', categoryId: 'entertainment' },
    ]);
    expect(suggest('netflix.com')).toBe('subscriptions');
    expect(suggest('Unknown shop')).toBeNull();
  });
});
