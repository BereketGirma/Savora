import { z } from 'zod';
import { CurrencyCodeSchema, IsoDateSchema, MinorUnitsSchema } from './primitives';

/**
 * Contract between the app and the bank connector (services/bank-connector). The connector
 * translates Plaid's API into these shapes; the app validates every response against them, since
 * anything from the network is untrusted.
 *
 * Amounts are already converted to Savora's convention: integer minor units, positive = money
 * in, negative = money out (Plaid uses the opposite sign and decimal numbers).
 */

export const ConnectorModeSchema = z.enum(['mock', 'sandbox', 'production']);
export type ConnectorMode = z.infer<typeof ConnectorModeSchema>;

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  mode: ConnectorModeSchema,
  version: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const LinkTokenResponseSchema = z.object({
  linkToken: z.string().min(1),
  expiration: z.string(),
  /** Mock mode only: a public token the app can exchange without the Plaid Link UI. */
  mockPublicToken: z.string().min(1).optional(),
});
export type LinkTokenResponse = z.infer<typeof LinkTokenResponseSchema>;

export const ExchangeRequestSchema = z.object({ publicToken: z.string().min(1).max(500) });

export const ExchangeResponseSchema = z.object({
  accessToken: z.string().min(1).max(500),
  itemId: z.string().min(1).max(200),
  institutionName: z.string().max(200).nullable(),
});
export type ExchangeResponse = z.infer<typeof ExchangeResponseSchema>;

/** Requests that act on a connected bank carry its access token. */
export const AccessTokenRequestSchema = z.object({ accessToken: z.string().min(1).max(500) });

export const BankAccountTypeSchema = z.enum([
  'depository',
  'credit',
  'loan',
  'investment',
  'other',
]);

export const BankAccountSchema = z.object({
  accountId: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  /** Last digits of the account number, if provided. */
  mask: z.string().max(10).nullable(),
  type: BankAccountTypeSchema,
  subtype: z.string().max(100).nullable(),
  currency: CurrencyCodeSchema,
  /** Current balance in minor units, signed like Savora accounts (debts negative). */
  currentBalanceMinor: MinorUnitsSchema.nullable(),
});
export type BankAccount = z.infer<typeof BankAccountSchema>;

export const AccountsResponseSchema = z.object({ accounts: z.array(BankAccountSchema).max(100) });

export const SyncRequestSchema = z.object({
  accessToken: z.string().min(1).max(500),
  /** Omit for the first sync. */
  cursor: z.string().max(256).optional(),
});

export const BankTransactionSchema = z.object({
  transactionId: z.string().min(1).max(200),
  accountId: z.string().min(1).max(200),
  date: IsoDateSchema,
  description: z.string().min(1).max(500),
  /** Savora sign convention: negative = money out. Never zero. */
  amountMinor: MinorUnitsSchema.refine((v) => v !== 0),
  currency: CurrencyCodeSchema,
  pending: z.boolean(),
});
export type BankTransaction = z.infer<typeof BankTransactionSchema>;

export const SyncResponseSchema = z.object({
  added: z.array(BankTransactionSchema).max(500),
  modified: z.array(BankTransactionSchema).max(500),
  removed: z.array(z.object({ transactionId: z.string().min(1).max(200) })).max(500),
  nextCursor: z.string().max(256),
  hasMore: z.boolean(),
});
export type SyncResponse = z.infer<typeof SyncResponseSchema>;

export const RemoveItemResponseSchema = z.object({ removed: z.literal(true) });

export const ErrorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
