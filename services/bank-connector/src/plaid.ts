import { z } from 'zod';

/**
 * The subset of Plaid's API that Savora uses, in Plaid's own shapes (validated with Zod, since
 * Plaid's responses are external input). `translate.ts` converts them to Savora's contract.
 * Docs: https://plaid.com/docs/api/
 */

export const PlaidAccountSchema = z.object({
  account_id: z.string(),
  name: z.string(),
  official_name: z.string().nullable().optional(),
  mask: z.string().nullable().optional(),
  type: z.string(),
  subtype: z.string().nullable().optional(),
  balances: z.object({
    current: z.number().nullable().optional(),
    iso_currency_code: z.string().nullable().optional(),
  }),
});
export type PlaidAccount = z.infer<typeof PlaidAccountSchema>;

export const PlaidTransactionSchema = z.object({
  transaction_id: z.string(),
  account_id: z.string(),
  /** Plaid convention: positive = money out of the account. */
  amount: z.number(),
  iso_currency_code: z.string().nullable().optional(),
  date: z.string(),
  authorized_date: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  merchant_name: z.string().nullable().optional(),
  pending: z.boolean(),
});
export type PlaidTransaction = z.infer<typeof PlaidTransactionSchema>;

const LinkTokenSchema = z.object({ link_token: z.string(), expiration: z.string() });
const ExchangeSchema = z.object({ access_token: z.string(), item_id: z.string() });
const ItemSchema = z.object({
  item: z.object({ institution_id: z.string().nullable().optional() }),
});
const InstitutionSchema = z.object({ institution: z.object({ name: z.string() }) });
const AccountsSchema = z.object({ accounts: z.array(PlaidAccountSchema) });
export const PlaidSyncSchema = z.object({
  added: z.array(PlaidTransactionSchema),
  modified: z.array(PlaidTransactionSchema),
  removed: z.array(z.object({ transaction_id: z.string() })),
  next_cursor: z.string(),
  has_more: z.boolean(),
});
export type PlaidSync = z.infer<typeof PlaidSyncSchema>;

export interface PlaidApi {
  createLinkToken(clientUserId: string): Promise<{ link_token: string; expiration: string }>;
  exchangePublicToken(publicToken: string): Promise<{ access_token: string; item_id: string }>;
  /** Best effort: `null` if the institution can't be determined. */
  institutionName(accessToken: string): Promise<string | null>;
  getAccounts(accessToken: string): Promise<PlaidAccount[]>;
  syncTransactions(accessToken: string, cursor: string | undefined): Promise<PlaidSync>;
  removeItem(accessToken: string): Promise<void>;
}

/** An error reported by Plaid. `code` is Plaid's `error_code`; the message is safe to show. */
export class PlaidError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'PlaidError';
  }
}

const PlaidErrorBodySchema = z.object({ error_code: z.string(), error_message: z.string() });

const BASE_URLS = {
  sandbox: 'https://sandbox.plaid.com',
  production: 'https://production.plaid.com',
} as const;
const REQUEST_TIMEOUT_MS = 30_000;

/** Real Plaid client. Credentials go in headers; request and response bodies are never logged. */
export function createPlaidClient(
  environment: keyof typeof BASE_URLS,
  credentials: { clientId: string; secret: string },
  fetchImpl: typeof fetch = fetch,
): PlaidApi {
  async function call<T>(path: string, body: object, schema: z.ZodType<T>): Promise<T> {
    const response = await fetchImpl(`${BASE_URLS[environment]}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'PLAID-CLIENT-ID': credentials.clientId,
        'PLAID-SECRET': credentials.secret,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = PlaidErrorBodySchema.safeParse(json);
      throw error.success
        ? new PlaidError(error.data.error_code, error.data.error_message, response.status)
        : new PlaidError(
            'UNKNOWN',
            `Plaid request failed with status ${response.status}`,
            response.status,
          );
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success)
      throw new PlaidError('INVALID_RESPONSE', 'Plaid returned an unexpected response', 502);
    return parsed.data;
  }

  return {
    createLinkToken: (clientUserId) =>
      call(
        '/link/token/create',
        {
          client_name: 'Savora',
          language: 'en',
          country_codes: ['US'],
          user: { client_user_id: clientUserId },
          products: ['transactions'],
        },
        LinkTokenSchema,
      ),
    exchangePublicToken: (publicToken) =>
      call('/item/public_token/exchange', { public_token: publicToken }, ExchangeSchema),
    async institutionName(accessToken) {
      try {
        const { item } = await call('/item/get', { access_token: accessToken }, ItemSchema);
        if (!item.institution_id) return null;
        const { institution } = await call(
          '/institutions/get_by_id',
          { institution_id: item.institution_id, country_codes: ['US'] },
          InstitutionSchema,
        );
        return institution.name;
      } catch {
        return null;
      }
    },
    getAccounts: async (accessToken) =>
      (await call('/accounts/get', { access_token: accessToken }, AccountsSchema)).accounts,
    syncTransactions: (accessToken, cursor) =>
      call(
        '/transactions/sync',
        { access_token: accessToken, count: 500, ...(cursor ? { cursor } : {}) },
        PlaidSyncSchema,
      ),
    async removeItem(accessToken) {
      await call('/item/remove', { access_token: accessToken }, z.object({}).passthrough());
    },
  };
}
