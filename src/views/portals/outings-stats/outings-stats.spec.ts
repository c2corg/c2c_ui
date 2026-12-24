// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { outingDays } from './outings-stats';

describe('outingDays', () => {
  it('gives the start of a one-day outing', () => {
    expect(outingDays({ date_start: '2024-02-10', date_end: '2024-02-10' })).toEqual(['2024-02-10']);
    expect(outingDays({ date_start: '2024-02-10', date_end: null })).toEqual(['2024-02-10']);
  });

  it('gives each day of a multi-day outing, across months, years and leap days', () => {
    expect(outingDays({ date_start: '2024-02-28', date_end: '2024-03-01' })).toEqual([
      '2024-02-28',
      '2024-02-29',
      '2024-03-01',
    ]);
    expect(outingDays({ date_start: '2023-12-31', date_end: '2024-01-01' })).toEqual(['2023-12-31', '2024-01-01']);
  });

  it('gives each day across a daylight saving change', () => {
    expect(outingDays({ date_start: '2024-03-30', date_end: '2024-04-01' })).toHaveLength(3);
  });

  it('gives the start only when the dates span more than a year (most likely a typo)', () => {
    expect(outingDays({ date_start: '1921-07-01', date_end: '2021-07-02' })).toEqual(['1921-07-01']);
    expect(outingDays({ date_start: '2024-01-01', date_end: '2024-12-31' })).toHaveLength(366);
  });

  it('gives nothing without a start', () => {
    expect(outingDays({})).toEqual([]);
  });
});
