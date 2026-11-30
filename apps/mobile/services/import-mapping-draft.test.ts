import { describe, expect, it } from 'vitest';
import {
  columnLabels,
  draftFromMapping,
  EMPTY_DRAFT,
  mappingFromDraft,
} from './import-mapping-draft';

describe('mappingFromDraft', () => {
  it('lists missing required columns', () => {
    expect(mappingFromDraft(EMPTY_DRAFT)).toEqual({
      ok: false,
      missing: ['date column', 'description column', 'amount column'],
    });
    expect(
      mappingFromDraft({
        ...EMPTY_DRAFT,
        dateColumn: 0,
        descriptionColumn: 1,
        amountKind: 'split',
        debitColumn: 2,
        creditColumn: 2,
      }),
    ).toEqual({ ok: false, missing: ['different money-in and money-out columns'] });
  });

  it('round-trips signed and split mappings', () => {
    const signed = mappingFromDraft({
      ...EMPTY_DRAFT,
      dateColumn: 0,
      descriptionColumn: 1,
      amountColumn: 2,
      invert: true,
    });
    expect(signed.ok && signed.mapping.amount).toEqual({ kind: 'signed', column: 2, invert: true });
    if (!signed.ok) throw new Error('expected mapping');
    expect(mappingFromDraft(draftFromMapping(signed.mapping))).toEqual(signed);

    const split = mappingFromDraft({
      ...EMPTY_DRAFT,
      dateColumn: 0,
      descriptionColumn: 1,
      amountKind: 'split',
      debitColumn: 2,
      creditColumn: 3,
    });
    expect(split.ok && split.mapping.amount).toEqual({
      kind: 'split',
      debitColumn: 2,
      creditColumn: 3,
    });
  });
});

describe('columnLabels', () => {
  const rows = [
    { fields: ['Date', 'Description'] },
    { fields: ['2026-11-01', 'A very long merchant description'] },
  ];

  it('combines header names with a truncated sample', () => {
    expect(columnLabels(rows, true)).toEqual([
      'Date · 2026-11-01',
      'Description · A very long merch…',
    ]);
  });

  it('falls back to column numbers without a header row', () => {
    expect(columnLabels(rows, false)).toEqual(['Column 1 · Date', 'Column 2 · Description']);
  });
});
