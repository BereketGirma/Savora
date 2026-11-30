import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateTimeSchema,
  IsoMonthSchema,
  NonNegativeMinorUnitsSchema,
} from './primitives';

export const BudgetSchema = z.object({
  id: IdSchema,
  categoryId: IdSchema,
  /** Budgets are monthly for now; other periods can be added when needed. */
  period: z.literal('monthly'),
  limitMinor: NonNegativeMinorUnitsSchema,
  currency: CurrencyCodeSchema,
  /** First month this budget applies to. */
  startMonth: IsoMonthSchema,
  createdAt: IsoDateTimeSchema,
});
export type Budget = z.infer<typeof BudgetSchema>;
