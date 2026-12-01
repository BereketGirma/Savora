import { beforeEach, describe, expect, it } from 'vitest';
import { createRepositories, type RecurringDecisionInput, type Repositories } from './index';
import { createMigratedTestDb } from './test-utils/node-sqlite-driver';

let repos: Repositories;

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
});

const netflix: RecurringDecisionInput = {
  detectionKey: 'netflix com|out|USD',
  merchant: 'NETFLIX.COM',
  accountId: null,
  categoryId: null,
  expectedAmountMinor: -1_799,
  currency: 'USD',
  frequency: 'monthly',
  nextExpectedDate: '2026-12-12',
  confidence: 0.95,
};

describe('recurring payment decisions', () => {
  it('confirms, updates in place, and dismisses by detection key', async () => {
    const confirmed = await repos.recurringPayments.decide(netflix, 'confirmed');
    expect(confirmed.status).toBe('confirmed');

    const updated = await repos.recurringPayments.decide(
      { ...netflix, expectedAmountMinor: -1_999 },
      'confirmed',
    );
    expect(updated.id).toBe(confirmed.id);
    expect(updated.createdAt).toBe(confirmed.createdAt);

    await repos.recurringPayments.decide(netflix, 'dismissed');
    const all = await repos.recurringPayments.list();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ status: 'dismissed', expectedAmountMinor: -1_799 });
  });

  it('forgets a decision', async () => {
    const saved = await repos.recurringPayments.decide(netflix, 'confirmed');
    await repos.recurringPayments.remove(saved.id);
    expect(await repos.recurringPayments.list()).toEqual([]);
  });

  it('validates input', async () => {
    await expect(
      repos.recurringPayments.decide({ ...netflix, confidence: 2 }, 'confirmed'),
    ).rejects.toThrow();
    await expect(
      repos.recurringPayments.decide({ ...netflix, nextExpectedDate: '12/12/2026' }, 'confirmed'),
    ).rejects.toThrow();
  });
});
