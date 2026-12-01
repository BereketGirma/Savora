import type { AddressInfo } from 'node:net';
import {
  AccountsResponseSchema,
  ExchangeResponseSchema,
  LinkTokenResponseSchema,
  SyncResponseSchema,
} from '@savora/finance-models';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config';
import { createMockPlaid, mockTransactions } from './mock-plaid';
import { createPlaidClient, PlaidError } from './plaid';
import { createConnectorServer } from './server';
import { plaidAmountToMinor, translateAccount, translateTransaction } from './translate';

const TOKEN = 'x'.repeat(43);

describe('loadConfig', () => {
  it('defaults to mock mode and requires a strong pairing token', () => {
    expect(loadConfig({ CONNECTOR_PAIRING_TOKEN: TOKEN })).toMatchObject({
      mode: 'mock',
      port: 8787,
      plaid: null,
    });
    expect(() => loadConfig({})).toThrow(/CONNECTOR_PAIRING_TOKEN/);
    expect(() => loadConfig({ CONNECTOR_PAIRING_TOKEN: 'short' })).toThrow(/at least 32/);
  });

  it('requires Plaid keys outside mock mode, without echoing them', () => {
    expect(() => loadConfig({ CONNECTOR_PAIRING_TOKEN: TOKEN, PLAID_MODE: 'sandbox' })).toThrow(
      /PLAID_CLIENT_ID/,
    );
    const config = loadConfig({
      CONNECTOR_PAIRING_TOKEN: TOKEN,
      PLAID_MODE: 'sandbox',
      PLAID_CLIENT_ID: 'id',
      PLAID_SECRET: 's3cret',
    });
    expect(config.plaid).toEqual({ clientId: 'id', secret: 's3cret' });
    expect(() => loadConfig({ CONNECTOR_PAIRING_TOKEN: TOKEN, PLAID_MODE: 'live' })).toThrow(
      /PLAID_MODE/,
    );
  });
});

describe('translation', () => {
  it('converts decimal amounts exactly', () => {
    expect(plaidAmountToMinor(12.34, 'USD')).toBe(1_234);
    expect(plaidAmountToMinor(0.1 + 0.2, 'USD')).toBeNull(); // 0.30000000000000004 is not exact cents
    expect(plaidAmountToMinor(-1_600, 'USD')).toBe(-160_000);
    expect(plaidAmountToMinor(1_500, 'JPY')).toBe(1_500);
    expect(plaidAmountToMinor(Number.NaN, 'USD')).toBeNull();
  });

  it('flips the sign, prefers authorized date and merchant name', () => {
    expect(
      translateTransaction({
        transaction_id: 't1',
        account_id: 'a1',
        amount: 84.2,
        iso_currency_code: 'USD',
        date: '2026-11-03',
        authorized_date: '2026-11-01',
        name: 'POS FRESH MKT 123',
        merchant_name: 'Fresh Market',
        pending: false,
      }),
    ).toEqual({
      transactionId: 't1',
      accountId: 'a1',
      date: '2026-11-01',
      description: 'Fresh Market',
      amountMinor: -8_420,
      currency: 'USD',
      pending: false,
    });
  });

  it('skips transactions it cannot represent exactly', () => {
    const base = {
      transaction_id: 't',
      account_id: 'a',
      date: '2026-11-01',
      pending: false,
      name: 'x',
    };
    expect(translateTransaction({ ...base, amount: 5, iso_currency_code: null })).toBeNull();
    expect(translateTransaction({ ...base, amount: 0, iso_currency_code: 'USD' })).toBeNull();
    expect(translateTransaction({ ...base, amount: 1.234, iso_currency_code: 'USD' })).toBeNull();
  });

  it('makes debts negative', () => {
    const card = translateAccount({
      account_id: 'c',
      name: 'Card',
      type: 'credit',
      balances: { current: 412.08, iso_currency_code: 'USD' },
    });
    expect(card).toMatchObject({ type: 'credit', currentBalanceMinor: -41_208 });
  });
});

describe('mock bank', () => {
  const today = new Date('2026-11-30T12:00:00Z');

  it('generates deterministic, exactly representable history', () => {
    const transactions = mockTransactions(today);
    expect(mockTransactions(today)).toEqual(transactions);
    expect(transactions.length).toBeGreaterThan(100);
    for (const t of transactions) expect(translateTransaction(t)).not.toBeNull();
  });

  it('pages through history with a cursor, then reports nothing new', async () => {
    const plaid = createMockPlaid(() => today);
    const { access_token } = await plaid.exchangePublicToken('public-mock-abc');
    let cursor: string | undefined;
    let total = 0;
    for (;;) {
      const page = await plaid.syncTransactions(access_token, cursor);
      total += page.added.length;
      cursor = page.next_cursor;
      if (!page.has_more) break;
    }
    expect(total).toBe(mockTransactions(today).length);
    expect((await plaid.syncTransactions(access_token, cursor)).added).toEqual([]);
  });

  it('only returns newer transactions for a cursor from an earlier day', async () => {
    const yesterday = createMockPlaid(() => new Date('2026-11-29T12:00:00Z'));
    const { access_token } = await yesterday.exchangePublicToken('public-mock-abc');
    let cursor: string | undefined;
    for (;;) {
      const page = await yesterday.syncTransactions(access_token, cursor);
      cursor = page.next_cursor;
      if (!page.has_more) break;
    }
    const nextDay = await createMockPlaid(() => today).syncTransactions(access_token, cursor);
    expect(nextDay.added.every((t) => t.date > '2026-11-29')).toBe(true);
  });

  it('rejects foreign tokens and cursors', async () => {
    const plaid = createMockPlaid(() => today);
    await expect(plaid.exchangePublicToken('public-sandbox-xyz')).rejects.toBeInstanceOf(
      PlaidError,
    );
    await expect(plaid.getAccounts('access-sandbox-xyz')).rejects.toBeInstanceOf(PlaidError);
    await expect(plaid.syncTransactions('access-mock-1', 'garbage')).rejects.toThrow('cursor');
  });
});

describe('real Plaid client (fake fetch)', () => {
  it('sends credentials in headers, validates responses, and maps errors', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith('/accounts/get')) {
        return new Response(
          JSON.stringify({ error_code: 'ITEM_LOGIN_REQUIRED', error_message: 'Log in again' }),
          { status: 400 },
        );
      }
      return new Response(
        JSON.stringify({ link_token: 'link-sandbox-1', expiration: '2026-12-01T00:00:00Z' }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createPlaidClient('sandbox', { clientId: 'cid', secret: 'sec' }, fakeFetch);
    await expect(client.createLinkToken('u')).resolves.toEqual({
      link_token: 'link-sandbox-1',
      expiration: '2026-12-01T00:00:00Z',
    });
    expect(calls[0]!.url).toBe('https://sandbox.plaid.com/link/token/create');
    expect(calls[0]!.init.headers).toMatchObject({
      'PLAID-CLIENT-ID': 'cid',
      'PLAID-SECRET': 'sec',
    });
    expect(String(calls[0]!.init.body)).not.toContain('sec');

    await expect(client.getAccounts('access-sandbox-1')).rejects.toMatchObject({
      code: 'ITEM_LOGIN_REQUIRED',
      status: 400,
    });
  });

  it('rejects malformed Plaid responses', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ unexpected: true }), {
        status: 200,
      })) as unknown as typeof fetch;
    const client = createPlaidClient('sandbox', { clientId: 'c', secret: 's' }, fakeFetch);
    await expect(client.exchangePublicToken('p')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });
});

describe('HTTP server (mock mode)', () => {
  const logs: string[] = [];
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    await close?.();
    logs.length = 0;
  });

  async function start() {
    const server = createConnectorServer({
      mode: 'mock',
      pairingToken: TOKEN,
      plaid: createMockPlaid(() => new Date('2026-11-30T12:00:00Z')),
      log: (line) => logs.push(line),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    close = () => new Promise((resolve) => server.close(() => resolve()));
    const { port } = server.address() as AddressInfo;
    const call = (path: string, body?: unknown, token: string | null = TOKEN) =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    return call;
  }

  it('runs the full connect-and-sync flow with validated responses', async () => {
    const call = await start();
    expect(await (await call('/v1/health', undefined, null)).json()).toEqual({
      ok: true,
      mode: 'mock',
      version: '0.1.0',
    });

    const link = LinkTokenResponseSchema.parse(await (await call('/v1/link-token', {})).json());
    const exchanged = ExchangeResponseSchema.parse(
      await (await call('/v1/exchange', { publicToken: link.mockPublicToken })).json(),
    );
    expect(exchanged.institutionName).toBe('Mock Bank');

    const accounts = AccountsResponseSchema.parse(
      await (await call('/v1/accounts', { accessToken: exchanged.accessToken })).json(),
    );
    expect(accounts.accounts.map((a) => a.name)).toEqual([
      'Mock Bank Everyday Checking',
      'Mock Credit Card',
    ]);

    const sync = SyncResponseSchema.parse(
      await (await call('/v1/transactions/sync', { accessToken: exchanged.accessToken })).json(),
    );
    expect(sync.added.length).toBe(100);
    expect(sync.hasMore).toBe(true);

    expect(
      await (await call('/v1/item/remove', { accessToken: exchanged.accessToken })).json(),
    ).toEqual({ removed: true });

    // Logs are one line per request and never contain tokens or financial data.
    expect(logs).toHaveLength(6);
    const allLogs = logs.join('\n');
    expect(allLogs).not.toContain(TOKEN);
    expect(allLogs).not.toContain(exchanged.accessToken);
    expect(allLogs).not.toContain('Payroll');
  });

  it('rejects missing or wrong pairing tokens', async () => {
    const call = await start();
    expect((await call('/v1/link-token', {}, null)).status).toBe(401);
    expect((await call('/v1/link-token', {}, 'y'.repeat(43))).status).toBe(401);
    expect((await call('/v1/link-token', {}, `${TOKEN}x`)).status).toBe(401);
  });

  it('validates input and maps errors', async () => {
    const call = await start();
    expect((await call('/v1/nope', {})).status).toBe(404);
    expect((await call('/v1/exchange', { publicToken: '' })).status).toBe(400);
    const bad = await call('/v1/accounts', { accessToken: 'access-sandbox-123' });
    expect(bad.status).toBe(502);
    expect(await bad.json()).toEqual({
      error: {
        code: 'INVALID_ACCESS_TOKEN',
        message: 'This access token is not valid for the mock bank.',
      },
    });
    expect((await call('/v1/accounts', { accessToken: 'x'.repeat(70_000) })).status).toBe(413);
  });
});
