import {
  type CsvColumnMapping,
  CsvColumnMappingSchema,
  type DateFormat,
  type DecimalSeparator,
} from '@savora/finance-models';

/** Editable form of a column mapping, where required columns may still be unset. */
export interface MappingDraft {
  hasHeaderRow: boolean;
  dateColumn: number | null;
  dateFormat: DateFormat;
  descriptionColumn: number | null;
  amountKind: 'signed' | 'split';
  amountColumn: number | null;
  invert: boolean;
  debitColumn: number | null;
  creditColumn: number | null;
  decimalSeparator: DecimalSeparator;
  externalIdColumn: number | null;
}

export const EMPTY_DRAFT: MappingDraft = {
  hasHeaderRow: true,
  dateColumn: null,
  dateFormat: 'YMD',
  descriptionColumn: null,
  amountKind: 'signed',
  amountColumn: null,
  invert: false,
  debitColumn: null,
  creditColumn: null,
  decimalSeparator: '.',
  externalIdColumn: null,
};

export function draftFromMapping(mapping: CsvColumnMapping): MappingDraft {
  return {
    hasHeaderRow: mapping.hasHeaderRow,
    dateColumn: mapping.dateColumn,
    dateFormat: mapping.dateFormat,
    descriptionColumn: mapping.descriptionColumn,
    amountKind: mapping.amount.kind,
    amountColumn: mapping.amount.kind === 'signed' ? mapping.amount.column : null,
    invert: mapping.amount.kind === 'signed' && mapping.amount.invert,
    debitColumn: mapping.amount.kind === 'split' ? mapping.amount.debitColumn : null,
    creditColumn: mapping.amount.kind === 'split' ? mapping.amount.creditColumn : null,
    decimalSeparator: mapping.decimalSeparator,
    externalIdColumn: mapping.externalIdColumn,
  };
}

export type DraftResult =
  { ok: true; mapping: CsvColumnMapping } | { ok: false; missing: string[] };

/** Completes a draft into a validated mapping, or lists what the user still has to choose. */
export function mappingFromDraft(draft: MappingDraft): DraftResult {
  const missing: string[] = [];
  if (draft.dateColumn === null) missing.push('date column');
  if (draft.descriptionColumn === null) missing.push('description column');
  if (draft.amountKind === 'signed' && draft.amountColumn === null) missing.push('amount column');
  if (draft.amountKind === 'split') {
    if (draft.debitColumn === null) missing.push('money-out column');
    if (draft.creditColumn === null) missing.push('money-in column');
    if (draft.debitColumn !== null && draft.debitColumn === draft.creditColumn) {
      missing.push('different money-in and money-out columns');
    }
  }
  if (missing.length > 0) return { ok: false, missing };

  const parsed = CsvColumnMappingSchema.safeParse({
    hasHeaderRow: draft.hasHeaderRow,
    dateColumn: draft.dateColumn,
    dateFormat: draft.dateFormat,
    descriptionColumn: draft.descriptionColumn,
    amount:
      draft.amountKind === 'signed'
        ? { kind: 'signed', column: draft.amountColumn, invert: draft.invert }
        : { kind: 'split', debitColumn: draft.debitColumn, creditColumn: draft.creditColumn },
    decimalSeparator: draft.decimalSeparator,
    externalIdColumn: draft.externalIdColumn,
  });
  return parsed.success
    ? { ok: true, mapping: parsed.data }
    : { ok: false, missing: ['a valid mapping'] };
}

/** Labels for column pickers: header name (if any) plus a sample value from the first data row. */
export function columnLabels(
  rows: readonly { fields: string[] }[],
  hasHeaderRow: boolean,
): string[] {
  const columns = Math.max(0, ...rows.slice(0, 50).map((r) => r.fields.length));
  const header = hasHeaderRow ? (rows[0]?.fields ?? []) : [];
  const sample = rows[hasHeaderRow ? 1 : 0]?.fields ?? [];
  return Array.from({ length: columns }, (_, i) => {
    const name = header[i]?.trim() || `Column ${i + 1}`;
    const example = sample[i]?.trim();
    return example
      ? `${name} · ${example.length > 18 ? `${example.slice(0, 17)}…` : example}`
      : name;
  });
}
