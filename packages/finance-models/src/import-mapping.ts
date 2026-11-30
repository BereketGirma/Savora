import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema } from './primitives';

/** Field order of dates in a file. Any of `-`, `/`, `.` may separate the fields. */
export const DateFormatSchema = z.enum(['YMD', 'MDY', 'DMY']);
export type DateFormat = z.infer<typeof DateFormatSchema>;

export const DecimalSeparatorSchema = z.enum(['.', ',']);
export type DecimalSeparator = z.infer<typeof DecimalSeparatorSchema>;

const ColumnIndexSchema = z.int().nonnegative().max(199);

/**
 * How amounts are laid out in a bank export:
 * - `signed`: one column; `invert` flips the sign for exports that list spending as positive.
 * - `split`: separate money-out (debit) and money-in (credit) columns, both unsigned.
 */
export const AmountMappingSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('signed'), column: ColumnIndexSchema, invert: z.boolean() }),
  z.object({
    kind: z.literal('split'),
    debitColumn: ColumnIndexSchema,
    creditColumn: ColumnIndexSchema,
  }),
]);
export type AmountMapping = z.infer<typeof AmountMappingSchema>;

/** Which CSV column holds which transaction field. Columns are zero-based indexes. */
export const CsvColumnMappingSchema = z.object({
  hasHeaderRow: z.boolean(),
  dateColumn: ColumnIndexSchema,
  dateFormat: DateFormatSchema,
  descriptionColumn: ColumnIndexSchema,
  amount: AmountMappingSchema,
  decimalSeparator: DecimalSeparatorSchema,
  /** Bank-assigned transaction ID, if the export has one. Strongest duplicate signal. */
  externalIdColumn: ColumnIndexSchema.nullable(),
});
export type CsvColumnMapping = z.infer<typeof CsvColumnMappingSchema>;

/** A mapping the user chose to remember, matched to future files by their header row. */
export const SavedImportMappingSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(100),
  /** Normalized header row; identifies files from the same bank export format. */
  headerSignature: z.string().min(1).max(5_000),
  mapping: CsvColumnMappingSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type SavedImportMapping = z.infer<typeof SavedImportMappingSchema>;
