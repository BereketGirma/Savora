import { describe, expect, it } from 'vitest';
import { addDays, formatIsoDate, formatMonth, monthRange, todayIsoDate } from './dates';

describe('dates', () => {
  it('formats months and dates without time-zone drift', () => {
    expect(formatMonth('2026-11')).toBe('November 2026');
    expect(formatIsoDate('2027-01-01')).toBe('Jan 1, 2027');
  });

  it('uses the local calendar for today', () => {
    expect(todayIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('computes inclusive month ranges including leap years', () => {
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
});
