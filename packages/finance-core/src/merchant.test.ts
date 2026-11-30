import { describe, expect, it } from 'vitest';
import { merchantKey } from './merchant';

describe('merchantKey', () => {
  it('strips bank noise, store numbers, and references', () => {
    expect(merchantKey('POS PURCHASE STARBUCKS #1234 SEATTLE')).toBe('starbucks seattle');
    expect(merchantKey('Starbucks #5678 Seattle')).toBe('starbucks seattle');
    expect(merchantKey('PURCHASE AUTHORIZED ON 11/04 NETFLIX.COM 866-579-7172 CA')).toBe(
      'netflix com ca',
    );
    expect(merchantKey('SQ *BLUE BOTTLE COFFEE')).toBe('blue bottle coffee');
    expect(merchantKey('ACH DEBIT  City Power & Water  REF 0042199')).toBe('city power water ref');
  });

  it('is stable for already-clean input', () => {
    expect(merchantKey('Fresh Market')).toBe('fresh market');
  });

  it('returns an empty key for purely numeric descriptions', () => {
    expect(merchantKey('123456')).toBe('');
  });
});
