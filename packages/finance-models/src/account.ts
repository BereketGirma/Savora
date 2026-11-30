import { z } from 'zod';
import { CurrencyCodeSchema, IdSchema, IsoDateTimeSchema, MinorUnitsSchema } from './primitives';

export const AccountTypeSchema = z.enum([
  'checking',
  'savings',
  'credit_card',
  'cash',
  'investment',
  'loan',
  'other',
]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const AccountSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(100),
  type: AccountTypeSchema,
  currency: CurrencyCodeSchema,
  /** Balance when the account was added to Savora. Signed: liabilities are negative. */
  openingBalanceMinor: MinorUnitsSchema,
  createdAt: IsoDateTimeSchema,
});
export type Account = z.infer<typeof AccountSchema>;
