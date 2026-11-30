import type { IsoDate, IsoMonth } from '@savora/finance-models';

const pad = (value: number) => String(value).padStart(2, '0');

function parseMonth(month: IsoMonth): [number, number] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return [y, m];
}

export function monthOf(date: IsoDate): IsoMonth {
  return date.slice(0, 7);
}

/** Shifts a calendar month: addMonths('2026-11', 3) → '2027-02'. */
export function addMonths(month: IsoMonth, count: number): IsoMonth {
  const [y, m] = parseMonth(month);
  const index = y * 12 + (m - 1) + count;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** Whole months from `from` to `to` (negative if `to` is earlier). */
export function monthsBetween(from: IsoMonth, to: IsoMonth): number {
  const [y1, m1] = parseMonth(from);
  const [y2, m2] = parseMonth(to);
  return (y2 - y1) * 12 + (m2 - m1);
}

/**
 * Number of monthly contributions that fit between `today` and `deadline`, assuming one
 * contribution per month starting this month. A deadline earlier in the month than today's date
 * leaves that final month without a contribution:
 * 2026-11-30 → 2027-11-30 gives 12; 2026-11-30 → 2027-11-15 gives 11.
 */
export function contributionMonths(today: IsoDate, deadline: IsoDate): number {
  const whole = monthsBetween(monthOf(today), monthOf(deadline));
  const dayToday = Number(today.slice(8, 10));
  const dayDeadline = Number(deadline.slice(8, 10));
  return Math.max(0, dayDeadline >= dayToday ? whole : whole - 1);
}
