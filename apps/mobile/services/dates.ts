import type { IsoDate, IsoMonth } from '@savora/finance-models';

const pad = (value: number) => String(value).padStart(2, '0');

/** Today's date in the device's local calendar, `YYYY-MM-DD`. */
export function todayIsoDate(now = new Date()): IsoDate {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Shifts a calendar date by whole days, without time-zone drift. */
export function addDays(date: IsoDate, days: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** First and last calendar dates of a month, inclusive. */
export function monthRange(month: IsoMonth): { from: IsoDate; to: IsoDate } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${pad(lastDay)}` };
}

/** "2026-11" → "November 2026". */
export function formatMonth(month: IsoMonth, locale = 'en-US'): string {
  const [year, monthIndex] = month.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthIndex - 1, 1)));
}

/** "2027-11-30" → "Nov 30, 2027". Parsed as UTC so the calendar date never shifts by time zone. */
export function formatIsoDate(date: IsoDate, locale = 'en-US'): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
