import { type ConnectorMode, ConnectorModeSchema } from '@savora/finance-models';
import { z } from 'zod';

/** Pairing tokens shorter than this are rejected; `npm run generate-token` makes 43-char ones. */
export const MIN_PAIRING_TOKEN_LENGTH = 32;

export interface ConnectorConfig {
  mode: ConnectorMode;
  host: string;
  port: number;
  /** Shared secret the app sends as `Authorization: Bearer …`. */
  pairingToken: string;
  plaid: { clientId: string; secret: string } | null;
}

const EnvSchema = z.object({
  PLAID_MODE: ConnectorModeSchema.default('mock'),
  PLAID_CLIENT_ID: z.string().optional(),
  PLAID_SECRET: z.string().optional(),
  CONNECTOR_PAIRING_TOKEN: z.string().optional(),
  CONNECTOR_HOST: z.string().default('0.0.0.0'),
  CONNECTOR_PORT: z.coerce.number().int().min(1).max(65_535).default(8787),
});

/**
 * Reads configuration from environment variables. Fails fast with a readable message instead of
 * starting in an insecure or half-configured state. Secret values are never echoed.
 */
export function loadConfig(env: Record<string, string | undefined>): ConnectorConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid configuration: ${issue?.path.join('.')} ${issue?.message}`);
  }
  const e = parsed.data;

  const pairingToken = e.CONNECTOR_PAIRING_TOKEN ?? '';
  if (pairingToken.length < MIN_PAIRING_TOKEN_LENGTH) {
    throw new Error(
      `CONNECTOR_PAIRING_TOKEN must be at least ${MIN_PAIRING_TOKEN_LENGTH} characters. Run "npm run generate-token" and put the result in services/bank-connector/.env.`,
    );
  }

  if (e.PLAID_MODE !== 'mock' && (!e.PLAID_CLIENT_ID || !e.PLAID_SECRET)) {
    throw new Error(
      `PLAID_CLIENT_ID and PLAID_SECRET are required when PLAID_MODE=${e.PLAID_MODE}.`,
    );
  }

  return {
    mode: e.PLAID_MODE,
    host: e.CONNECTOR_HOST,
    port: e.CONNECTOR_PORT,
    pairingToken,
    plaid:
      e.PLAID_MODE === 'mock' ? null : { clientId: e.PLAID_CLIENT_ID!, secret: e.PLAID_SECRET! },
  };
}
