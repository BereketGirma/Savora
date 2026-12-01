import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  MinorUnitsSchema,
} from './primitives';

export const RecurrenceFrequencySchema = z.enum([
  'weekly',
  'biweekly',
  'monthly',
  'quarterly',
  'yearly',
]);
export type RecurrenceFrequency = z.infer<typeof RecurrenceFrequencySchema>;

/** Detected payments start as `suggested` and only become `confirmed` through user action. */
export const RecurringPaymentStatusSchema = z.enum(['suggested', 'confirmed', 'dismissed']);
export type RecurringPaymentStatus = z.infer<typeof RecurringPaymentStatusSchema>;

export const RecurringPaymentSchema = z.object({
  id: IdSchema,
  merchant: z.string().trim().min(1).max(200),
  accountId: IdSchema.nullable(),
  categoryId: IdSchema.nullable(),
  /** Signed like `Transaction.amountMinor`: negative for bills, positive for recurring income. */
  expectedAmountMinor: MinorUnitsSchema,
  currency: CurrencyCodeSchema,
  frequency: RecurrenceFrequencySchema,
  nextExpectedDate: IsoDateSchema.nullable(),
  /** Detection confidence in [0, 1]. User-created entries use 1. */
  confidence: z.number().min(0).max(1),
  /**
   * Stable key of the detected pattern (normalized merchant + direction). Links the user's
   * confirm/dismiss decision to future detections of the same pattern. `null` if user-created.
   */
  detectionKey: z.string().min(1).max(300).nullable(),
  status: RecurringPaymentStatusSchema,
  createdAt: IsoDateTimeSchema,
});
export type RecurringPayment = z.infer<typeof RecurringPaymentSchema>;
