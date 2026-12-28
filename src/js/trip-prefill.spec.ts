import { describe, expect, it } from 'vitest';

import { parseTripQuery, timeInputValue, tripQueryValue } from './trip-prefill';

describe('trip-prefill', () => {
  it('writes and reads the trip of the url, the position rounded', () => {
    const value = tripQueryValue({ lon: 5.72456, lat: 45.18712, date: '2026-12-05', time: 7 * 60 + 5, waypoint: 42 });
    expect(value).toBe('5.725,45.187,2026-12-05,0705,42');
    expect(parseTripQuery(value)).toEqual({ lon: 5.725, lat: 45.187, date: '2026-12-05', time: 425, waypoint: 42 });
  });

  it('keeps a departure after the midnight in the day', () => {
    expect(tripQueryValue({ lon: 5, lat: 45, date: '2026-12-05', time: 25 * 60, waypoint: 1 })).toBe(
      '5.000,45.000,2026-12-05,2359,1'
    );
  });

  it('refuses an invalid trip', () => {
    expect(parseTripQuery(undefined)).toBeNull();
    expect(parseTripQuery('5,45,2026-12-05,2460,1')).toBeNull();
    expect(parseTripQuery('200,45,2026-12-05,0700,1')).toBeNull();
    expect(parseTripQuery('5,45,2026-12-05,0700')).toBeNull();
  });

  it('gives the value of a time input', () => {
    expect(timeInputValue(7 * 60 + 5)).toBe('07:05');
  });
});
