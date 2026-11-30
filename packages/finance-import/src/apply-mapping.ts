import { parseAmountToMinor } from '@savora/finance-core';
import type { CsvColumnMapping, CurrencyCode, IsoDate, MinorUnits } from '@savora/finance-models';
import { parseDate } from './dates';

const MAX_DESCRIPTION_LENGTH = 500;
const MAX_EXTERNAL_ID_LENGTH = 200;

/** A validated row, ready to become a `Transaction` once an account and category are chosen. */
export interface TransactionDraft {
  date: IsoDate;
  description: string;
  amountMinor: MinorUnits;
  externalTransactionId: string | null;
}

export type ImportRow =
  | { lineNumber: number; status: 'valid'; draft: TransactionDraft }
  | { lineNumber: number; status: 'invalid'; errors: string[] }
  /** Rows that are well-formed but carry no transaction, e.g. zero-amount balance lines. */
  | { lineNumber: number; status: 'skipped'; reason: string };

function readAmount(
  fields: readonly string[],
  mapping: CsvColumnMapping,
  currency: CurrencyCode,
): { value: MinorUnits } | { error: string } {
  const options = { decimalSeparator: mapping.decimalSeparator };
  const { amount } = mapping;

  if (amount.kind === 'signed') {
    const raw = fields[amount.column] ?? '';
    if (raw.trim() === '') return { error: 'Amount is empty' };
    const parsed = parseAmountToMinor(raw, currency, options);
    if (!parsed.ok) return { error: parsed.error };
    return { value: amount.invert ? -parsed.value : parsed.value };
  }

  const debitRaw = (fields[amount.debitColumn] ?? '').trim();
  const creditRaw = (fields[amount.creditColumn] ?? '').trim();
  const debit = debitRaw === '' ? null : parseAmountToMinor(debitRaw, currency, options);
  const credit = creditRaw === '' ? null : parseAmountToMinor(creditRaw, currency, options);
  if (debit && !debit.ok) return { error: `Debit: ${debit.error}` };
  if (credit && !credit.ok) return { error: `Credit: ${credit.error}` };

  const debitValue = debit?.ok ? Math.abs(debit.value) : 0;
  const creditValue = credit?.ok ? Math.abs(credit.value) : 0;
  if (debit === null && credit === null) return { error: 'Both debit and credit are empty' };
  if (debitValue !== 0 && creditValue !== 0) {
    return { error: 'Row has both a debit and a credit amount' };
  }
  return { value: creditValue - debitValue };
}

/**
 * Converts parsed CSV rows into validated drafts using the column mapping.
 * Nothing is rounded or guessed: rows that cannot be read exactly are reported as invalid.
 */
export function applyMapping(
  rows: readonly { lineNumber: number; fields: string[] }[],
  mapping: CsvColumnMapping,
  currency: CurrencyCode,
): ImportRow[] {
  const dataRows = mapping.hasHeaderRow ? rows.slice(1) : rows;

  return dataRows.map(({ lineNumber, fields }): ImportRow => {
    const errors: string[] = [];

    const rawDate = fields[mapping.dateColumn] ?? '';
    const date = parseDate(rawDate, mapping.dateFormat);
    if (!date) errors.push(rawDate ? `Unrecognized date "${rawDate}"` : 'Date is empty');

    const description = (fields[mapping.descriptionColumn] ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_DESCRIPTION_LENGTH);
    if (!description) errors.push('Description is empty');

    const amount = readAmount(fields, mapping, currency);
    if ('error' in amount) errors.push(amount.error);

    if (errors.length > 0 || !date || 'error' in amount) {
      return { lineNumber, status: 'invalid', errors };
    }
    if (amount.value === 0) return { lineNumber, status: 'skipped', reason: 'Zero amount' };

    const rawId =
      mapping.externalIdColumn === null ? '' : (fields[mapping.externalIdColumn] ?? '').trim();
    return {
      lineNumber,
      status: 'valid',
      draft: {
        date,
        description,
        amountMinor: amount.value,
        externalTransactionId: rawId ? rawId.slice(0, MAX_EXTERNAL_ID_LENGTH) : null,
      },
    };
  });
}
