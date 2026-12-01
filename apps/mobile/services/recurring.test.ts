import { createRepositories, type Repositories } from '@savora/finance-db';
import { beforeEach, describe, expect, it } from 'vitest';
// Test-only helper; not part of finance-db's public entry point.
import { createMigratedTestDb } from '../../../packages/finance-db/src/test-utils/node-sqlite-driver';
import {
  confirmedMonthlyOutflowMinor,
  decisionInputFrom,
  loadRecurring,
  upcomingPayments,
} from './recurring';

const TODAY = '2026-11-30';
let repos: Repositories;

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
  const account = await repos.accounts.create({
    name: 'Checking',
    type: 'checking',
    currency: 'USD',
    openingBalanceMinor: 0,
  });
  const add = (date: string, description: string, amountMinor: number) =>
    repos.transactions.create({
      accountId: account.id,
      categoryId: null,
      date,
      description,
      amountMinor,
    });
  for (const month of ['08', '09', '10', '11']) {
    await add(`2026-${month}-03`, 'Spotify', -1_199);
    await add(`2026-${month}-08`, 'Comcast Internet', -8_000);
  }
  await add('2025-12-10', 'Car insurance', -60_000);
  await add('2026-06-10', 'Car insurance', -60_000); // semi-annual: not a supported frequency
});

describe('recurring overview', () => {
  it('suggests detected patterns until the user decides', async () => {
    const initial = await loadRecurring(repos, TODAY);
    expect(initial.suggested.map((i) => i.merchant)).toEqual(['Spotify', 'Comcast Internet']);
    expect(initial.confirmed).toEqual([]);

    const [spotify, comcast] = initial.suggested;
    await repos.recurringPayments.decide(decisionInputFrom(spotify!), 'confirmed');
    await repos.recurringPayments.decide(decisionInputFrom(comcast!), 'dismissed');

    const after = await loadRecurring(repos, TODAY);
    expect(after.confirmed.map((i) => [i.merchant, i.nextExpectedDate, i.stillDetected])).toEqual([
      ['Spotify', '2026-12-03', true],
    ]);
    expect(after.suggested).toEqual([]);
    expect(after.dismissed.map((i) => i.merchant)).toEqual(['Comcast Internet']);
  });

  it('keeps confirmed payments that stopped appearing, flagged as not detected', async () => {
    const [spotify] = (await loadRecurring(repos, TODAY)).suggested;
    await repos.recurringPayments.decide(decisionInputFrom(spotify!), 'confirmed');
    const later = await loadRecurring(repos, '2027-03-15'); // months without Spotify charges
    expect(later.confirmed).toMatchObject([{ merchant: 'Spotify', stillDetected: false }]);
  });

  it('lists upcoming payments and monthly totals', async () => {
    const overview = await loadRecurring(repos, TODAY);
    for (const item of overview.suggested)
      await repos.recurringPayments.decide(decisionInputFrom(item), 'confirmed');
    const confirmed = await loadRecurring(repos, TODAY);
    expect(upcomingPayments(confirmed, TODAY, 5).map((i) => i.merchant)).toEqual(['Spotify']);
    expect(upcomingPayments(confirmed, TODAY, 14).map((i) => i.merchant)).toEqual([
      'Spotify',
      'Comcast Internet',
    ]);
    expect(confirmedMonthlyOutflowMinor(confirmed, 'USD')).toBe(9_199);
  });
});
