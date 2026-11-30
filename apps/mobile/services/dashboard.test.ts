import {
  AccountSchema,
  CategorySchema,
  SavingsGoalSchema,
  TransactionSchema,
} from '@savora/finance-models';
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../demo/demo-dataset';
import { buildDashboard, formatIsoDate, formatMonth } from './dashboard';

describe('demo dataset', () => {
  it('conforms to the shared schemas', () => {
    for (const account of demoDataset.accounts) AccountSchema.parse(account);
    for (const category of demoDataset.categories) CategorySchema.parse(category);
    for (const transaction of demoDataset.transactions) TransactionSchema.parse(transaction);
    for (const goal of demoDataset.goals) SavingsGoalSchema.parse(goal);
  });

  it('is labeled as demo data', () => {
    expect(demoDataset.source).toBe('demo');
  });
});

describe('buildDashboard', () => {
  const model = buildDashboard(demoDataset);

  it('matches the product brief figures', () => {
    expect(model.cashFlow).toEqual({
      currency: 'USD',
      incomeMinor: 320_000,
      expensesMinor: 245_000,
      netMinor: 75_000,
    });
  });

  it('excludes the savings transfer from spending but counts it in savings balance', () => {
    expect(model.categories.map((row) => row.name)).not.toContain('Transfer');
    expect(model.currentSavingsMinor).toBe(150_000);
  });

  it('orders categories by spend with shares summing to 1', () => {
    expect(model.categories[0]?.name).toBe('Rent');
    const totalShare = model.categories.reduce((sum, row) => sum + row.share, 0);
    expect(totalShare).toBeCloseTo(1);
  });

  it('computes goal progress', () => {
    expect(model.goals[0]?.progress.ratio).toBeCloseTo(0.3);
  });
});

describe('date formatting', () => {
  it('formats months and dates without time-zone drift', () => {
    expect(formatMonth('2026-11')).toBe('November 2026');
    expect(formatIsoDate('2027-01-01')).toBe('Jan 1, 2027');
  });
});
