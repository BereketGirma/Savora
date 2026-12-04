import type { AddressInfo } from 'node:net';
import { createRepositories, type Repositories } from '@savora/finance-db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// Test-only helpers: the in-memory database and the real connector server in mock mode.
import { createMigratedTestDb } from '../../../../packages/finance-db/src/test-utils/node-sqlite-driver';
import { createMockPlaid } from '../../../../services/bank-connector/src/mock-plaid';
import { createConnectorServer } from '../../../../services/bank-connector/src/server';
import {
  beginConnection,
  completeConnection,
  disconnectBank,
  reconcileTokensAfterRestore,
  syncConnection,
  type TokenStore,
} from './bank-sync';
import {
  type ConnectorClient,
  ConnectorError,
  createConnectorClient,
  normalizeConnectorUrl,
} from './connector-client';

const PAIRING = 'p'.repeat(43);
let repos: Repositories;
let client: ConnectorClient;
let serverUrl: string;
let tokens: TokenStore & { values: Map<string, string> };
let stop: () => Promise<void>;
let now = new Date('2026-11-30T12:00:00Z');
const serverLogs: string[] = [];

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
  const values = new Map<string, string>();
  tokens = {
    values,
    get: async (id) => values.get(id) ?? null,
    set: async (id, token) => void values.set(id, token),
    delete: async (id) => void values.delete(id),
  };
  const server = createConnectorServer({
    mode: 'mock',
    pairingToken: PAIRING,
    plaid: createMockPlaid(() => now),
    log: (line) => serverLogs.push(line),
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  stop = () => new Promise((resolve) => server.close(() => resolve()));
  serverUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  client = createConnectorClient({ url: serverUrl, pairingToken: PAIRING });
});

afterEach(async () => {
  await stop();
  now = new Date('2026-11-30T12:00:00Z');
});

async function connectMockBank(include: 'all' | 'checking' = 'all') {
  const { publicToken } = await beginConnection(client);
  const { connection, accounts } = await completeConnection(repos, client, tokens, publicToken);
  const chosen = include === 'all' ? accounts : accounts.filter((a) => a.type === 'depository');
  await repos.bankConnections.linkAccounts(connection.id, chosen);
  const result = await syncConnection(repos, client, tokens, connection.id);
  return { connection, accounts, result };
}

describe('connector client', () => {
  it('normalizes URLs and rejects bad ones', () => {
    expect(normalizeConnectorUrl(' http://192.168.1.20:8787/ ')).toBe('http://192.168.1.20:8787');
    expect(normalizeConnectorUrl('192.168.1.20')).toBeNull();
    expect(() => createConnectorClient({ url: 'nope', pairingToken: PAIRING })).toThrow(
      ConnectorError,
    );
  });

  it('reports a wrong pairing token and an unreachable connector clearly', async () => {
    const wrong = createConnectorClient({ url: serverUrl, pairingToken: 'x'.repeat(43) });
    await expect(wrong.linkToken()).rejects.toMatchObject({
      code: 'unauthorized',
      message: 'The pairing token does not match the connector.',
    });
    const offline = createConnectorClient({ url: 'http://127.0.0.1:1', pairingToken: PAIRING });
    await expect(offline.health()).rejects.toMatchObject({ code: 'unreachable' });
  });
});

describe('bank connection flow (mock bank)', () => {
  it('connects, stores the token only in the token store, and syncs a year of history', async () => {
    const { connection, result } = await connectMockBank();

    expect(tokens.values.get(connection.id)).toMatch(/^access-mock-/);
    // The access token is not anywhere in the database.
    const stored = await repos.bankConnections.get(connection.id);
    expect(JSON.stringify(stored)).not.toContain('access-mock-');

    expect(result.added).toBeGreaterThan(150);
    expect(result.skippedPending).toBe(1);
    const accounts = await repos.accounts.list();
    expect(accounts.map((a) => [a.name, a.type, a.balanceMinor])).toEqual([
      ['Mock Bank Everyday Checking ••0000', 'checking', 241_837],
      ['Mock Credit Card ••1111', 'credit_card', -41_208],
    ]);
    expect(stored).toMatchObject({ status: 'active', institutionName: 'Mock Bank' });
    expect(stored.cursor).toBeTruthy();
  });

  it('only imports accounts the user chose', async () => {
    const { result } = await connectMockBank('checking');
    expect(result.skippedUnlinked).toBeGreaterThan(0);
    expect((await repos.accounts.list()).map((a) => a.type)).toEqual(['checking']);
  });

  it('syncs incrementally without duplicates', async () => {
    const { connection } = await connectMockBank();
    const count = await repos.transactions.count();
    const again = await syncConnection(repos, client, tokens, connection.id);
    expect(again.added).toBe(0);
    expect(await repos.transactions.count()).toBe(count);

    now = new Date('2026-12-08T12:00:00Z'); // a week later: new payroll, groceries, Netflix…
    const later = await syncConnection(repos, client, tokens, connection.id);
    expect(later.added).toBeGreaterThan(0);
    expect(await repos.transactions.count()).toBe(count + later.added);
  });

  it('marks the connection as errored when the token is missing', async () => {
    const { connection } = await connectMockBank();
    await tokens.delete(connection.id);
    await expect(syncConnection(repos, client, tokens, connection.id)).rejects.toMatchObject({
      code: 'missing_token',
    });
    expect((await repos.bankConnections.get(connection.id)).status).toBe('error');
  });

  it('disconnects: revokes, deletes the token, and keeps or deletes data as chosen', async () => {
    const kept = await connectMockBank();
    expect(
      await disconnectBank(repos, client, tokens, kept.connection.id, { deleteData: false }),
    ).toEqual({ revoked: true });
    expect(tokens.values.size).toBe(0);
    expect(await repos.bankConnections.list()).toEqual([]);
    expect((await repos.accounts.list()).length).toBe(2);

    const deleted = await connectMockBank();
    await disconnectBank(repos, client, tokens, deleted.connection.id, { deleteData: true });
    expect((await repos.accounts.list()).length).toBe(2); // only the first connection's accounts remain
  });

  it('after a restore, flags connections without a token and drops replaced tokens', async () => {
    const present = await connectMockBank();
    const missing = await connectMockBank('checking');
    await tokens.delete(missing.connection.id); // as on a new device: backups carry no tokens
    tokens.values.set('replaced-connection', 'access-mock-old');

    const result = await reconcileTokensAfterRestore(repos, tokens, [
      present.connection.id,
      'replaced-connection',
    ]);
    expect(result).toEqual({ needsReconnect: 1 });
    expect((await repos.bankConnections.get(present.connection.id)).status).toBe('active');
    expect(await repos.bankConnections.get(missing.connection.id)).toMatchObject({
      status: 'error',
      lastError: expect.stringMatching(/access key for this bank is missing/),
    });
    expect([...tokens.values.keys()]).toEqual([present.connection.id]);
  });

  it('never logs tokens or transaction details on the connector', async () => {
    await connectMockBank();
    const logs = serverLogs.join('\n');
    expect(logs).not.toContain(PAIRING);
    expect(logs).not.toContain('access-mock-');
    expect(logs).not.toContain('Payroll');
  });
});
