import {
  AccountsResponseSchema,
  type BankAccount,
  ErrorResponseSchema,
  type ExchangeResponse,
  ExchangeResponseSchema,
  type HealthResponse,
  HealthResponseSchema,
  type LinkTokenResponse,
  LinkTokenResponseSchema,
  RemoveItemResponseSchema,
  type SyncResponse,
  SyncResponseSchema,
} from '@savora/finance-models';
import type { z } from 'zod';

export interface ConnectorSettings {
  /** e.g. http://192.168.1.20:8787 */
  url: string;
  pairingToken: string;
}

/** A failure talking to the connector. `message` is safe to show the user. */
export class ConnectorError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ConnectorError';
  }
}

const TIMEOUT_MS = 30_000;

export function normalizeConnectorUrl(url: string): string | null {
  const trimmed = url.trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+(:\d+)?$/.test(trimmed) ? trimmed : null;
}

/**
 * Client for the local bank connector. Every response is validated against the shared schema
 * before use. The pairing token and access tokens are sent only to the configured connector.
 */
export function createConnectorClient(
  settings: ConnectorSettings,
  fetchImpl: typeof fetch = fetch,
) {
  const base = normalizeConnectorUrl(settings.url);
  if (!base)
    throw new ConnectorError(
      'invalid_url',
      'Enter the connector URL shown when it starts, like http://192.168.1.20:8787',
    );

  async function call<T>(path: string, schema: z.ZodType<T>, body?: object): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.pairingToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ConnectorError(
        'unreachable',
        'Could not reach the bank connector. Is it running, and is this device on the same network?',
      );
    }
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401)
        throw new ConnectorError('unauthorized', 'The pairing token does not match the connector.');
      const error = ErrorResponseSchema.safeParse(json);
      throw new ConnectorError(
        error.success ? error.data.error.code : 'http_error',
        error.success
          ? error.data.error.message
          : `The connector returned an error (${response.status}).`,
      );
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success)
      throw new ConnectorError('invalid_response', 'The connector sent an unexpected response.');
    return parsed.data;
  }

  return {
    health: (): Promise<HealthResponse> => call('/v1/health', HealthResponseSchema),
    linkToken: (): Promise<LinkTokenResponse> =>
      call('/v1/link-token', LinkTokenResponseSchema, {}),
    exchange: (publicToken: string): Promise<ExchangeResponse> =>
      call('/v1/exchange', ExchangeResponseSchema, { publicToken }),
    accounts: async (accessToken: string): Promise<BankAccount[]> =>
      (await call('/v1/accounts', AccountsResponseSchema, { accessToken })).accounts,
    sync: (accessToken: string, cursor: string | null): Promise<SyncResponse> =>
      call('/v1/transactions/sync', SyncResponseSchema, {
        accessToken,
        ...(cursor ? { cursor } : {}),
      }),
    removeItem: async (accessToken: string): Promise<void> => {
      await call('/v1/item/remove', RemoveItemResponseSchema, { accessToken });
    },
  };
}

export type ConnectorClient = ReturnType<typeof createConnectorClient>;
