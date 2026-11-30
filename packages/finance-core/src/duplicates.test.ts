import { describe, expect, it } from 'vitest';
import { type DuplicateCheckEntry, detectDuplicates, type ExistingEntry } from './duplicates';

const base: DuplicateCheckEntry = {
  accountId: 'acct',
  date: '2026-11-10',
  amountMinor: -450,
  description: 'Blue Bottle Coffee',
  externalTransactionId: null,
};

function existing(id: string, overrides: Partial<ExistingEntry> = {}): ExistingEntry {
  return { ...base, id, ...overrides };
}

describe('detectDuplicates', () => {
  it('marks matching bank IDs as likely duplicates regardless of other fields', () => {
    const [result] = detectDuplicates(
      [{ ...base, externalTransactionId: 'X1', description: 'Different text' }],
      [existing('e1', { externalTransactionId: 'X1' })],
    );
    expect(result).toEqual({
      status: 'likely',
      matchedId: 'e1',
      reason: 'Same bank transaction ID',
    });
  });

  it('treats same date, amount, and normalized merchant as likely', () => {
    const [result] = detectDuplicates(
      [{ ...base, description: 'POS PURCHASE BLUE BOTTLE COFFEE #12' }],
      [existing('e1')],
    );
    expect(result?.status).toBe('likely');
  });

  it('flags nearby dates as possible, and far dates as unique', () => {
    const results = detectDuplicates(
      [
        { ...base, date: '2026-11-12' },
        { ...base, date: '2026-11-20' },
      ],
      [existing('e1')],
    );
    expect(results.map((r) => r.status)).toEqual(['possible', 'unique']);
  });

  it('flags same date and amount with a different merchant as possible', () => {
    const [result] = detectDuplicates([{ ...base, description: 'Other Shop' }], [existing('e1')]);
    expect(result?.status).toBe('possible');
  });

  it('never matches across accounts or amounts', () => {
    const results = detectDuplicates(
      [
        { ...base, accountId: 'other' },
        { ...base, amountMinor: -451 },
      ],
      [existing('e1')],
    );
    expect(results.map((r) => r.status)).toEqual(['unique', 'unique']);
  });

  it('matches each existing transaction at most once', () => {
    const results = detectDuplicates([base, base], [existing('e1')]);
    expect(results.map((r) => r.status)).toEqual(['likely', 'possible']);
    expect(results[1]?.reason).toBe('Repeated within this file');
  });

  it('lets a stronger match claim an existing transaction before a weaker one', () => {
    const results = detectDuplicates(
      [
        { ...base, date: '2026-11-11' }, // would be "possible" for e1
        base, // exact "likely" match for e1
      ],
      [existing('e1')],
    );
    expect(results.map((r) => r.status)).toEqual(['unique', 'likely']);
  });
});
