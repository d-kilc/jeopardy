import { describe, expect, it } from 'vitest';
import { formatMoney } from './types';

describe('formatMoney', () => {
  it('formats gains and losses with thousands separators', () => {
    expect(formatMoney(0)).toBe('$0');
    expect(formatMoney(200)).toBe('$200');
    expect(formatMoney(-400)).toBe('-$400');
    expect(formatMoney(12000)).toBe('$12,000');
    expect(formatMoney(-12000)).toBe('-$12,000');
  });

  it('prints negative zero as $0', () => {
    // `-0 < 0` is false, so it slips past the sign branch and then prints its
    // own sign: "$-0". Losing a $0 Final wager produces exactly this.
    expect(formatMoney(-0)).toBe('$0');
  });
});
