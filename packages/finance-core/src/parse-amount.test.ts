import { describe, expect, it } from 'vitest';
import { minorToDecimalString, parseAmountToMinor } from './money';

const ok = (value: number) => ({ ok: true, value });

describe('parseAmountToMinor', () => {
  it.each([
    ['12.34', 1_234],
    ['12', 1_200],
    ['12.3', 1_230],
    ['.5', 50],
    ['0.01', 1],
    ['1,234.56', 123_456],
    ['1,234,567.89', 123_456_789],
    ['-84.23', -8_423],
    ['−84.23', -8_423],
    ['84.23-', -8_423],
    ['(12.00)', -1_200],
    ['$1,234.56', 123_456],
    ['-$5', -500],
    ['$-5.00', -500],
    ['+3', 300],
    ['USD 10.00', 1_000],
    ['  7.50  ', 750],
    ['1 234.56', 123_456],
    ['0', 0],
  ])('parses %j', (input, expected) => {
    expect(parseAmountToMinor(input, 'USD')).toEqual(ok(expected));
  });

  it('supports comma decimal separators', () => {
    expect(parseAmountToMinor('1.234,56', 'EUR', { decimalSeparator: ',' })).toEqual(ok(123_456));
    expect(parseAmountToMinor('-12,5 €', 'EUR', { decimalSeparator: ',' })).toEqual(ok(-1_250));
  });

  it('respects currency minor digits', () => {
    expect(parseAmountToMinor('1,500', 'JPY')).toEqual(ok(1_500));
    expect(parseAmountToMinor('1.5', 'JPY').ok).toBe(false);
    expect(parseAmountToMinor('1.234', 'BHD')).toEqual(ok(1_234));
  });

  it.each([
    '',
    '   ',
    'abc',
    '12.345', // too precise for USD; never rounded silently
    '1.2.3',
    '12,34', // malformed thousands grouping with "." decimals
    '1,23,456.00',
    '$',
    '--5',
    '(-5)',
    '-5-',
    '9007199254740993',
    '1e5',
    'NaN',
  ])('rejects %j', (input) => {
    expect(parseAmountToMinor(input, 'USD').ok).toBe(false);
  });

  it('rejects dot-decimal input when comma decimals are expected', () => {
    expect(parseAmountToMinor('12.34', 'EUR', { decimalSeparator: ',' }).ok).toBe(false);
  });
});

describe('minorToDecimalString', () => {
  it.each([
    [1_234, 'USD', '12.34'],
    [-5, 'USD', '-0.05'],
    [0, 'USD', '0.00'],
    [1_500, 'JPY', '1500'],
  ] as const)('formats %d %s as %s', (minor, currency, expected) => {
    expect(minorToDecimalString(minor, currency)).toBe(expected);
  });

  it('round-trips with parseAmountToMinor', () => {
    for (const value of [1, -1, 99, 100, 123_456_789, -987_654]) {
      expect(parseAmountToMinor(minorToDecimalString(value, 'USD'), 'USD')).toEqual(ok(value));
    }
  });
});
