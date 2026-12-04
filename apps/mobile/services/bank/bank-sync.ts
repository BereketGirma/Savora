import type { BankConnection, Repositories, SyncBatch, SyncResult } from '@savora/finance-db';
import type { BankAccount, BankTransaction } from '@savora/finance-models';
import { buildCategorySuggester } from '../import-review';
import { type ConnectorClient, ConnectorError } from './connector-client';

/** Where Plaid access tokens live. On device this is secure storage; tests use memory. */
export interface TokenStore {
  get(connectionId: string): Promise<string | null>;
  set(connectionId: string, accessToken: string): Promise<void>;
  delete(connectionId: string): Promise<void>;
}

/** Stops runaway pagination; Plaid pages hold up to 500 transactions. */
const MAX_SYNC_PAGES = 100;

const MISSING_TOKEN_MESSAGE =
  'The access key for this bank is missing. Disconnect and connect it again.';

/**
 * Runs after a backup is restored. Backups never contain access tokens, so restored connections
 * whose token is not on this device are marked as needing reconnection, and tokens belonging to
 * connections that the restore replaced are deleted. Those replaced connections are not revoked
 * at the bank (the connector may be unreachable); the restore screen says so beforehand.
 */
export async function reconcileTokensAfterRestore(
  repos: Repositories,
  tokens: TokenStore,
  previousConnectionIds: readonly string[],
): Promise<{ needsReconnect: number }> {
  const restored = await repos.bankConnections.list();
  const restoredIds = new Set(restored.map((connection) => connection.id));
  await Promise.all(
    previousConnectionIds
      .filter((id) => !restoredIds.has(id))
      .map((id) => tokens.delete(id).catch(() => undefined)),
  );
  let needsReconnect = 0;
  for (const connection of restored) {
    if (connection.status === 'disconnected') continue;
    if ((await tokens.get(connection.id)) !== null) continue;
    await repos.bankConnections.markError(connection.id, MISSING_TOKEN_MESSAGE);
    needsReconnect += 1;
  }
  return { needsReconnect };
}

function safeMessage(error: unknown): string {
  return error instanceof ConnectorError ? error.message : 'Sync failed unexpectedly.';
}

/**
 * Starts a connection. In mock mode the connector hands back a public token directly. Real Plaid
 * needs the Plaid Link UI, which is not integrated yet, so this reports that honestly.
 */
export async function beginConnection(client: ConnectorClient): Promise<{ publicToken: string }> {
  const health = await client.health();
  const link = await client.linkToken();
  if (health.mode === 'mock' && link.mockPublicToken) return { publicToken: link.mockPublicToken };
  throw new ConnectorError(
    'link_unavailable',
    'Connecting a real or sandbox bank needs the Plaid Link screen, which is not added to the app yet. Run the connector in mock mode to try the flow.',
  );
}

/**
 * Exchanges the public token, records the connection, stores the access token in the token
 * store (never the database), and returns the bank's accounts for the user to choose from.
 * If anything fails midway, the partial connection is cleaned up.
 */
export async function completeConnection(
  repos: Repositories,
  client: ConnectorClient,
  tokens: TokenStore,
  publicToken: string,
): Promise<{ connection: BankConnection; accounts: BankAccount[] }> {
  const exchanged = await client.exchange(publicToken);
  let connection: BankConnection | null = null;
  try {
    connection = await repos.bankConnections.create({
      itemId: exchanged.itemId,
      institutionName: exchanged.institutionName,
    });
    await tokens.set(connection.id, exchanged.accessToken);
    const accounts = await client.accounts(exchanged.accessToken);
    return { connection, accounts };
  } catch (error) {
    await client.removeItem(exchanged.accessToken).catch(() => undefined);
    if (connection) {
      await tokens.delete(connection.id).catch(() => undefined);
      await repos.bankConnections
        .remove(connection.id, { deleteData: true })
        .catch(() => undefined);
    }
    throw error;
  }
}

/**
 * Downloads every new page from the connector, then applies them in one database transaction.
 * Per Plaid's guidance, a failure anywhere restarts from the stored cursor next time, so partial
 * syncs are never saved. Linked balances are then reconciled to the bank's current balances.
 */
export async function syncConnection(
  repos: Repositories,
  client: ConnectorClient,
  tokens: TokenStore,
  connectionId: string,
): Promise<SyncResult> {
  const connection = await repos.bankConnections.get(connectionId);
  if (connection.status === 'disconnected') {
    throw new ConnectorError(
      'disconnected',
      'This bank is disconnected. Connect it again to sync.',
    );
  }
  const accessToken = await tokens.get(connectionId);
  if (!accessToken) {
    await repos.bankConnections.markError(connectionId, MISSING_TOKEN_MESSAGE);
    throw new ConnectorError(
      'missing_token',
      'The access key for this bank is missing on this device.',
    );
  }

  try {
    const added: BankTransaction[] = [];
    const modified: BankTransaction[] = [];
    const removed: { transactionId: string }[] = [];
    let cursor = connection.cursor;
    for (let page = 0; ; page += 1) {
      if (page >= MAX_SYNC_PAGES)
        throw new ConnectorError('too_many_pages', 'The bank returned more data than expected.');
      const response = await client.sync(accessToken, cursor);
      added.push(...response.added);
      modified.push(...response.modified);
      removed.push(...response.removed);
      cursor = response.nextCursor;
      if (!response.hasMore) break;
    }

    const history = await repos.transactions.recentCategorized();
    const batch: SyncBatch = { added, modified, removed, nextCursor: cursor ?? '' };
    const result = await repos.bankConnections.applySync(
      connectionId,
      batch,
      buildCategorySuggester(history),
    );
    await repos.bankConnections.reconcileBalances(connectionId, await client.accounts(accessToken));
    return result;
  } catch (error) {
    await repos.bankConnections.markError(connectionId, safeMessage(error));
    throw error;
  }
}

/**
 * Disconnects a bank: asks Plaid (via the connector) to revoke access, deletes the access token
 * from this device, and removes the connection. Synced transactions are kept unless `deleteData`.
 * Returns whether Plaid confirmed the revocation; if not, the user should revoke at their bank.
 */
export async function disconnectBank(
  repos: Repositories,
  client: ConnectorClient | null,
  tokens: TokenStore,
  connectionId: string,
  { deleteData }: { deleteData: boolean },
): Promise<{ revoked: boolean }> {
  const accessToken = await tokens.get(connectionId);
  let revoked = false;
  if (accessToken && client) {
    revoked = await client.removeItem(accessToken).then(
      () => true,
      () => false,
    );
  }
  await tokens.delete(connectionId);
  await repos.bankConnections.remove(connectionId, { deleteData });
  return { revoked };
}
