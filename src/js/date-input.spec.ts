// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isCompleteDate, isSettledDate } from './date-input';

describe('date inputs', () => {
  // what a Chromium date input gives, digit after digit, when 2026 is typed as the year
  it('takes the dates which year is still typed for incomplete ones', () => {
    expect(['0002-11-30', '0020-11-30', '0202-11-30', '2026-11-30'].map(isCompleteDate)).toEqual([
      false,
      false,
      false,
      true,
    ]);
  });

  it('takes a five digit year (a date typed in the order of another language) for a wrong date', () => {
    expect(isCompleteDate('12026-03-01')).toBe(false);
    expect(isSettledDate('12026-03-01')).toBe(false);
  });

  it('keeps old dates', () => {
    expect(isCompleteDate('1786-08-08')).toBe(true);
  });

  it('takes no date (a cleared input) for a settled one', () => {
    expect(isCompleteDate('')).toBe(false);
    expect(isSettledDate('')).toBe(true);
    expect(isSettledDate(null)).toBe(true);
    expect(isSettledDate(undefined)).toBe(true);
    expect(isSettledDate('0202-11-30')).toBe(false);
  });
});
