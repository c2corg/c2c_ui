import { describe, expect, it } from 'vitest';

import { publicTransportShares } from './public-transport-share';

const outings = (year: number, total: number, byPublicTransport: number) =>
  Array.from({ length: total }, (_, i) => ({ date_start: `${year}-06-01`, public_transport: i < byPublicTransport }));

describe('publicTransportShares', () => {
  it('gives the share by year, in order', () => {
    const years = publicTransportShares([...outings(2026, 20, 1), ...outings(2021, 40, 2)]);
    expect(years).toEqual([
      { year: 2021, total: 40, count: 2, share: 0.05 },
      { year: 2026, total: 20, count: 1, share: 0.05 },
    ]);
  });

  it('leaves out the years of too few outings and the outings without date', () => {
    const years = publicTransportShares([...outings(2010, 9, 9), ...outings(2020, 10, 0), { date_start: null }]);
    expect(years.map((year) => year.year)).toEqual([2020]);
    expect(years[0]!.share).toBe(0);
  });
});
