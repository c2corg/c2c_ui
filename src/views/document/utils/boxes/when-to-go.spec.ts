import { describe, expect, it } from 'vitest';

import { busynessOf, periods, whenToGo } from './when-to-go';

import type { RouteCrowding } from '@/js/apis/c2c/schemas';

const month = (number: number, outings: number, rank: number | null, inSeason = true) => ({
  month: number,
  outings,
  rated: outings,
  in_season: inSeason,
  rank: inSeason ? rank : null,
});

const crowding = (months: RouteCrowding['months'], rank: number | null = 0.9, rated = 100): RouteCrowding => ({
  outings: months.reduce((sum, m) => sum + m.outings, 0),
  rated,
  rank,
  months,
});

describe('whenToGo', () => {
  it('recommends the months of the season quieter than the middle of the other routes', () => {
    const result = whenToGo(
      crowding([
        month(5, 70, 0.7),
        month(6, 139, 0.9),
        month(7, 115, 0.95),
        month(8, 67, 0.85),
        month(9, 70, 0.4),
        month(10, 55, 0.3),
        month(11, 2, null, false),
      ])
    )!;
    expect(result.recommended).toEqual([8, 9]);
    expect(result.quietCompared).toBe(true);
    expect(result.busyness).toBe('very-busy');
    // the busiest month is the top of the chart; out of season: no bar
    expect(result.months[5]!.height).toBe(1);
    expect(result.months[10]).toMatchObject({ outings: 2, height: 0, rank: null, inSeason: false, recommended: false });
    expect(result.months[9]!.rank).toBe(0.3);
    expect(result.months[0]).toMatchObject({ outings: 0, height: 0, inSeason: false });
  });

  it('else recommends the least crowded third of the season of the route', () => {
    const result = whenToGo(crowding([month(1, 50, 0.9), month(2, 40, 0.95), month(3, 30, 0.6)]))!;
    expect(result.recommended).toEqual([2]);
    expect(result.quietCompared).toBe(false);
  });

  it('recommends nothing with too few outings telling how crowded it was', () => {
    const result = whenToGo(crowding([month(1, 50, 0.2), month(2, 40, 0.3)], null, 4))!;
    expect(result.recommended).toEqual([]);
    expect(result.busyness).toBeNull();
  });

  it('has nothing to show for a route with few outings', () => {
    expect(whenToGo(crowding([], null, 0))).toBeNull();
  });
});

describe('busynessOf', () => {
  it('reads the rank of the route among the others', () => {
    expect([0.95, 0.8, 0.6, 0.5, 0.2, null].map(busynessOf)).toEqual([
      'very-busy',
      'very-busy',
      'busy',
      'busy',
      'quiet',
      null,
    ]);
  });
});

describe('periods', () => {
  it('groups the months in a row, the year going round', () => {
    expect(periods([8, 9])).toEqual([[8, 9]]);
    expect(periods([11, 0, 1])).toEqual([[11, 1]]);
    expect(periods([2, 5, 6])).toEqual([
      [2, 2],
      [5, 6],
    ]);
    expect(periods([])).toEqual([]);
  });
});
