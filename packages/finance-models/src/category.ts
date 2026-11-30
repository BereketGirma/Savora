import { z } from 'zod';
import { IdSchema, NonNegativeMinorUnitsSchema } from './primitives';

export const CategoryTypeSchema = z.enum(['income', 'expense', 'transfer']);
export type CategoryType = z.infer<typeof CategoryTypeSchema>;

/** Lowest and highest allowed disruption weights. Higher means "more painful to cut". */
export const MIN_DISRUPTION_WEIGHT = 0;
export const MAX_DISRUPTION_WEIGHT = 10;

export const CategorySchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(60),
  type: CategoryTypeSchema,
  /** Essential categories (rent, utilities) are never proposed for discretionary cuts. */
  isEssential: z.boolean(),
  /** Monthly floor the optimizer may not reduce below. `null` means no floor configured. */
  minimumSpendMinor: NonNegativeMinorUnitsSchema.nullable(),
  /** How disruptive a reduction in this category is to the user's life. */
  disruptionWeight: z.number().min(MIN_DISRUPTION_WEIGHT).max(MAX_DISRUPTION_WEIGHT),
});
export type Category = z.infer<typeof CategorySchema>;
