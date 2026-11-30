import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  MinorUnitsSchema,
} from './primitives';

export const TransactionSourceSchema = z.enum(['manual', 'csv_import', 'bank_sync']);
export type TransactionSource = z.infer<typeof TransactionSourceSchema>;

export const TransactionSchema = z.object({
  id: IdSchema,
  accountId: IdSchema,
  /** `null` while the transaction is uncategorized. */
  categoryId: IdSchema.nullable(),
  /** Date the transaction posted, in the account's local calendar. */
  date: IsoDateSchema,
  description: z.string().trim().min(1).max(500),
  /**
   * Signed amount in minor units: positive = money in (inflow), negative = money out (outflow).
   * Zero-value transactions are rejected because they carry no cash-flow meaning.
   */
  amountMinor: MinorUnitsSchema.refine((value) => value !== 0, 'Amount must not be zero'),
  currency: CurrencyCodeSchema,
  /** Normalized merchant name, when known. */
  merchant: z.string().trim().min(1).max(200).nullable(),
  source: TransactionSourceSchema,
  /** Identifier assigned by an importer or bank provider; used for duplicate detection. */
  externalTransactionId: z.string().min(1).max(200).nullable(),
  /** Shared by both legs of a transfer between the user's own accounts. */
  transferGroupId: IdSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type Transaction = z.infer<typeof TransactionSchema>;
