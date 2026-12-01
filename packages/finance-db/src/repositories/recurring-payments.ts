import {
  type IsoDate,
  type MinorUnits,
  type RecurrenceFrequency,
  type RecurringPayment,
  RecurringPaymentSchema,
  type RecurringPaymentStatus,
} from '@savora/finance-models';
import type { DbDeps, SqlDriver } from '../driver';
import { NotFoundError, parseOrThrow } from '../errors';

interface RecurringRow {
  id: string;
  merchant: string;
  account_id: string | null;
  category_id: string | null;
  expected_amount_minor: number;
  currency: string;
  frequency: RecurrenceFrequency;
  next_expected_date: string | null;
  confidence: number;
  status: RecurringPaymentStatus;
  detection_key: string | null;
  created_at: string;
}

/** A detected pattern as the user saw it when deciding. */
export interface RecurringDecisionInput {
  detectionKey: string;
  merchant: string;
  accountId: string | null;
  categoryId: string | null;
  expectedAmountMinor: MinorUnits;
  currency: string;
  frequency: RecurrenceFrequency;
  nextExpectedDate: IsoDate | null;
  confidence: number;
}

function toRecurring(row: RecurringRow): RecurringPayment {
  return {
    id: row.id,
    merchant: row.merchant,
    accountId: row.account_id,
    categoryId: row.category_id,
    expectedAmountMinor: row.expected_amount_minor,
    currency: row.currency,
    frequency: row.frequency,
    nextExpectedDate: row.next_expected_date,
    confidence: row.confidence,
    status: row.status,
    detectionKey: row.detection_key,
    createdAt: row.created_at,
  };
}

/**
 * Stores the user's decisions about detected recurring payments. Suggestions themselves are
 * recomputed from transactions each time; only confirmations and dismissals are saved, keyed by
 * `detectionKey` so a decision sticks to the same pattern.
 */
export function createRecurringPaymentRepository(db: SqlDriver, deps: DbDeps) {
  return {
    async list(): Promise<RecurringPayment[]> {
      const rows = await db.all<RecurringRow>(
        'SELECT * FROM recurring_payments ORDER BY next_expected_date IS NULL, next_expected_date, merchant',
      );
      return rows.map(toRecurring);
    },

    /** Records (or changes) the decision for a detected pattern. */
    async decide(
      input: RecurringDecisionInput,
      status: Exclude<RecurringPaymentStatus, 'suggested'>,
    ): Promise<RecurringPayment> {
      return db.transaction(async (tx) => {
        const existing = await tx.first<RecurringRow>(
          'SELECT * FROM recurring_payments WHERE detection_key = ?',
          [input.detectionKey],
        );
        const payment = parseOrThrow(() =>
          RecurringPaymentSchema.parse({
            ...input,
            id: existing?.id ?? deps.generateId(),
            status,
            createdAt: existing?.created_at ?? deps.now(),
          }),
        );
        await tx.run(
          `INSERT INTO recurring_payments (id, merchant, account_id, category_id, expected_amount_minor, currency,
             frequency, next_expected_date, confidence, status, detection_key, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (detection_key) DO UPDATE SET
             merchant = excluded.merchant, account_id = excluded.account_id, category_id = excluded.category_id,
             expected_amount_minor = excluded.expected_amount_minor, currency = excluded.currency,
             frequency = excluded.frequency, next_expected_date = excluded.next_expected_date,
             confidence = excluded.confidence, status = excluded.status`,
          [
            payment.id,
            payment.merchant,
            payment.accountId,
            payment.categoryId,
            payment.expectedAmountMinor,
            payment.currency,
            payment.frequency,
            payment.nextExpectedDate,
            payment.confidence,
            payment.status,
            payment.detectionKey,
            payment.createdAt,
          ],
        );
        return payment;
      });
    },

    /** Forgets a decision, so the pattern is suggested again if still detected. */
    async remove(id: string): Promise<void> {
      const result = await db.run('DELETE FROM recurring_payments WHERE id = ?', [id]);
      if (result.changes === 0) throw new NotFoundError('Recurring payment');
    },
  };
}

export type RecurringPaymentRepository = ReturnType<typeof createRecurringPaymentRepository>;
