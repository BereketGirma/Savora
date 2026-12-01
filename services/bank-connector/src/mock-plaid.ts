import { randomBytes } from 'node:crypto';
import {
  PlaidError,
  type PlaidAccount,
  type PlaidApi,
  type PlaidSync,
  type PlaidTransaction,
} from './plaid';

/**
 * A fake bank for development without Plaid keys. Responses use Plaid's shapes, so the same
 * translation code runs in mock and real modes. Data is deterministic for a given "today":
 * a year of checking and credit-card history plus one pending charge.
 *
 * Nothing here is real financial data, and mock tokens only work against this mock.
 */

const MOCK_PUBLIC_PREFIX = 'public-mock-';
const MOCK_ACCESS_PREFIX = 'access-mock-';
const PAGE_SIZE = 100;
const HISTORY_DAYS = 365;

const ACCOUNTS: PlaidAccount[] = [
  {
    account_id: 'mock-checking',
    name: 'Mock Checking',
    official_name: 'Mock Bank Everyday Checking',
    mask: '0000',
    type: 'depository',
    subtype: 'checking',
    balances: { current: 2_418.37, iso_currency_code: 'USD' },
  },
  {
    account_id: 'mock-credit',
    name: 'Mock Credit Card',
    official_name: null,
    mask: '1111',
    type: 'credit',
    subtype: 'credit card',
    balances: { current: 412.08, iso_currency_code: 'USD' },
  },
];

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Deterministic history relative to `today`. Plaid sign convention: positive = money out. */
export function mockTransactions(today: Date): PlaidTransaction[] {
  const transactions: PlaidTransaction[] = [];
  const start = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - HISTORY_DAYS),
  );
  const add = (day: Date, account: string, name: string, amount: number, pending = false) => {
    transactions.push({
      transaction_id: `mock-${account}-${isoDay(day)}-${transactions.length}`,
      account_id: account,
      amount,
      iso_currency_code: 'USD',
      date: isoDay(day),
      authorized_date: isoDay(day),
      name,
      merchant_name: name,
      pending,
    });
  };

  for (let offset = 0; offset <= HISTORY_DAYS; offset += 1) {
    const day = new Date(start.getTime() + offset * 86_400_000);
    const dom = day.getUTCDate();
    const dow = day.getUTCDay();
    if (offset % 14 === 3) add(day, 'mock-checking', 'Acme Corp Payroll', -1_600);
    if (dom === 1) add(day, 'mock-checking', 'Maple Apartments Rent', 1_400);
    // Varying amounts are built from whole cents, as a real bank's decimals would be.
    if (dom === 6)
      add(
        day,
        'mock-checking',
        'City Power & Water',
        (11_842 + (day.getUTCMonth() % 3) * 715) / 100,
      );
    if (dom === 8) add(day, 'mock-credit', 'Netflix', 17.99);
    if (dom === 12) add(day, 'mock-credit', 'Spotify', 11.99);
    if (dow === 6) add(day, 'mock-credit', 'Fresh Market', (8_420 + (offset % 5) * 635) / 100);
    if (dow === 3 && offset % 3 === 0) add(day, 'mock-credit', 'Noodle House', 23.5);
    if (dom === 20) add(day, 'mock-checking', 'Mock Credit Card Payment', 400);
  }
  add(today, 'mock-credit', 'Corner Coffee', 4.75, true);
  return transactions;
}

/** Cursor format: `mock:<offset>:<today>`. Opaque to the app. */
function parseCursor(cursor: string | undefined): { offset: number; today: string } | null {
  if (!cursor) return null;
  const [prefix, offset, today] = cursor.split(':');
  if (prefix !== 'mock' || !offset || !today || !/^\d+$/.test(offset)) return null;
  return { offset: Number(offset), today };
}

export function createMockPlaid(now: () => Date = () => new Date()): PlaidApi {
  const requireToken = (accessToken: string) => {
    if (!accessToken.startsWith(MOCK_ACCESS_PREFIX)) {
      throw new PlaidError(
        'INVALID_ACCESS_TOKEN',
        'This access token is not valid for the mock bank.',
        400,
      );
    }
  };

  return {
    async createLinkToken() {
      return {
        link_token: `link-mock-${randomBytes(8).toString('hex')}`,
        expiration: new Date(now().getTime() + 4 * 3_600_000).toISOString(),
      };
    },
    async exchangePublicToken(publicToken) {
      if (!publicToken.startsWith(MOCK_PUBLIC_PREFIX)) {
        throw new PlaidError(
          'INVALID_PUBLIC_TOKEN',
          'This public token is not valid for the mock bank.',
          400,
        );
      }
      return {
        access_token: `${MOCK_ACCESS_PREFIX}${randomBytes(16).toString('hex')}`,
        item_id: `item-mock-${randomBytes(6).toString('hex')}`,
      };
    },
    async institutionName(accessToken) {
      requireToken(accessToken);
      return 'Mock Bank';
    },
    async getAccounts(accessToken) {
      requireToken(accessToken);
      return ACCOUNTS;
    },
    async syncTransactions(accessToken, cursor): Promise<PlaidSync> {
      requireToken(accessToken);
      const today = isoDay(now());
      const position = parseCursor(cursor);
      if (cursor && !position)
        throw new PlaidError('INVALID_CURSOR', 'The sync cursor is not valid.', 400);
      // A cursor from an earlier day: only transactions dated after it are new.
      const all = mockTransactions(now());
      const fresh =
        position && position.today !== today ? all.filter((t) => t.date > position.today) : all;
      const offset = position && position.today === today ? position.offset : 0;
      const page = fresh.slice(offset, offset + PAGE_SIZE);
      const nextOffset = offset + page.length;
      return {
        added: page,
        modified: [],
        removed: [],
        next_cursor: `mock:${nextOffset}:${today}`,
        has_more: nextOffset < fresh.length,
      };
    },
    async removeItem(accessToken) {
      requireToken(accessToken);
    },
  };
}

export function mockPublicToken(): string {
  return `${MOCK_PUBLIC_PREFIX}${randomBytes(8).toString('hex')}`;
}
