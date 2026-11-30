import { describe, expect, it } from 'vitest';
import { applyMapping } from './apply-mapping';
import { parseCsv } from './csv-parser';
import { detectMapping, headerSignature } from './detect-mapping';

function rowsOf(text: string) {
  const result = parseCsv(text);
  if (!result.ok) throw new Error(result.error);
  return result.value.rows;
}

const checkingExport = [
  'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
  '11/01/2026,11/02/2026,PAYROLL ACME INC,Income,Credit,"1,600.00",',
  '11/04/2026,11/05/2026,"FRESH MARKET #12, SEATTLE",Groceries,Sale,-128.50,',
  '11/06/2026,11/06/2026,City Power,Bills,Sale,-130.00,',
].join('\n');

describe('signed-amount export with headers', () => {
  const rows = rowsOf(checkingExport);
  const detection = detectMapping(rows.map((r) => r.fields));

  it('detects columns, date format, and header row', () => {
    expect(detection.mapping).toEqual({
      hasHeaderRow: true,
      dateColumn: 0,
      dateFormat: 'MDY',
      descriptionColumn: 2,
      amount: { kind: 'signed', column: 5, invert: false },
      decimalSeparator: '.',
      externalIdColumn: null,
    });
    expect(detection.columnLabels[5]).toBe('Amount');
  });

  it('produces exact drafts', () => {
    const result = applyMapping(rows, detection.mapping!, 'USD');
    expect(result).toEqual([
      {
        lineNumber: 2,
        status: 'valid',
        draft: {
          date: '2026-11-01',
          description: 'PAYROLL ACME INC',
          amountMinor: 160_000,
          externalTransactionId: null,
        },
      },
      {
        lineNumber: 3,
        status: 'valid',
        draft: {
          date: '2026-11-04',
          description: 'FRESH MARKET #12, SEATTLE',
          amountMinor: -12_850,
          externalTransactionId: null,
        },
      },
      {
        lineNumber: 4,
        status: 'valid',
        draft: {
          date: '2026-11-06',
          description: 'City Power',
          amountMinor: -13_000,
          externalTransactionId: null,
        },
      },
    ]);
  });

  it('builds a stable header signature', () => {
    expect(headerSignature(rows[0]!.fields)).toBe(
      'transaction date|post date|description|category|type|amount|memo',
    );
  });
});

describe('split debit/credit export', () => {
  const text = [
    'Date,Description,Debit,Credit,Balance,Transaction ID',
    '25/11/2026,Rent,1400.00,,600.00,T-1',
    '26/11/2026,Salary,,1600.00,2200.00,T-2',
    '27/11/2026,Balance check,0.00,,2200.00,T-3',
    '28/11/2026,Broken,10.00,5.00,2195.00,T-4',
  ].join('\n');
  const rows = rowsOf(text);
  const { mapping } = detectMapping(rows.map((r) => r.fields));

  it('detects the split layout, day-first dates, and bank IDs', () => {
    expect(mapping?.amount).toEqual({ kind: 'split', debitColumn: 2, creditColumn: 3 });
    expect(mapping?.dateFormat).toBe('DMY');
    expect(mapping?.externalIdColumn).toBe(5);
  });

  it('signs debits negative, skips zero rows, and rejects rows with both', () => {
    const result = applyMapping(rows, mapping!, 'USD');
    expect(result.map((r) => r.status)).toEqual(['valid', 'valid', 'skipped', 'invalid']);
    expect(result[0]?.status === 'valid' && result[0].draft.amountMinor).toBe(-140_000);
    expect(result[1]?.status === 'valid' && result[1].draft.externalTransactionId).toBe('T-2');
    expect(result[3]?.status === 'invalid' && result[3].errors).toEqual([
      'Row has both a debit and a credit amount',
    ]);
  });
});

describe('headerless, semicolon, comma-decimal export', () => {
  const text = ['01-11-2026;ALBERT HEIJN 1234;-12,50', '15-11-2026;SALARIS;2.500,00'].join('\n');
  const rows = rowsOf(text);
  const detection = detectMapping(rows.map((r) => r.fields));

  it('infers columns from content', () => {
    expect(detection.mapping).toMatchObject({
      hasHeaderRow: false,
      dateColumn: 0,
      descriptionColumn: 1,
      amount: { kind: 'signed', column: 2, invert: false },
      decimalSeparator: ',',
    });
    expect(detection.columnLabels).toEqual(['Column 1', 'Column 2', 'Column 3']);
    expect(detection.warnings.length).toBeGreaterThan(0);
  });

  it('reads comma decimals exactly', () => {
    const result = applyMapping(rows, detection.mapping!, 'EUR');
    expect(result.map((r) => r.status === 'valid' && r.draft.amountMinor)).toEqual([
      -1_250, 250_000,
    ]);
  });
});

describe('credit card export with positive spending', () => {
  it('inverts signs when the mapping says so', () => {
    const rows = rowsOf(
      'Date,Description,Amount\n2026-11-03,Streaming,15.99\n2026-11-09,Payment,-200.00',
    );
    const { mapping } = detectMapping(rows.map((r) => r.fields));
    const inverted = { ...mapping!, amount: { kind: 'signed' as const, column: 2, invert: true } };
    const result = applyMapping(rows, inverted, 'USD');
    expect(result.map((r) => r.status === 'valid' && r.draft.amountMinor)).toEqual([
      -1_599, 20_000,
    ]);
  });
});

describe('invalid rows', () => {
  it('reports every problem in a row without guessing', () => {
    const rows = rowsOf('Date,Description,Amount\n2026-02-30,,12.345\n2026-11-01,OK,1.00');
    const { mapping } = detectMapping(rows.map((r) => r.fields));
    expect(mapping).not.toBeNull();
    const [bad, good] = applyMapping(rows, mapping!, 'USD');
    expect(bad).toEqual({
      lineNumber: 2,
      status: 'invalid',
      errors: [
        'Unrecognized date "2026-02-30"',
        'Description is empty',
        '"12.345" has more than 2 decimal places',
      ],
    });
    expect(good?.status).toBe('valid');
  });

  it('returns no mapping when required columns are missing', () => {
    const detection = detectMapping([
      ['Name', 'Note'],
      ['a', 'b'],
    ]);
    expect(detection.mapping).toBeNull();
  });
});
