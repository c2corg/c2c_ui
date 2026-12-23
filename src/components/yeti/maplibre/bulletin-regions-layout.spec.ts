// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { currentIds, hiddenIds, idsByLevel, interiorPoint, isCurrent, ratedRows } from './bulletin-regions-layout';

import type { AvalancheDangerDay } from '@/js/apis/avalanche-bulletin-service';

const NOW = Date.parse('2026-01-20T12:00:00Z');
const rating = (region: string, max: number | null, validEnd: string | null = null): AvalancheDangerDay => ({
  region,
  date: '2026-01-20',
  danger: {
    max,
    low: max,
    high: max,
    elevationBound: null,
    bands: [],
    trend: null,
    problems: [],
    aspects: [],
    validEnd,
    groupId: null,
  },
});

describe('the ratings of the regions', () => {
  it('is current until the end of its bulletin', () => {
    expect(isCurrent(rating('FR-03', 3, '2026-01-20T17:00:00Z'), NOW)).toBe(true);
    expect(isCurrent(rating('FR-03', 3, '2026-01-20T11:00:00Z'), NOW)).toBe(false);
    expect(isCurrent(rating('FR-03', 3), NOW)).toBe(true);
  });
  it('colours the current regions that have a danger, not those with no distinct rating nor the old ones', () => {
    const rows = ratedRows(
      [
        rating('FR-03', 3),
        rating('FR-04', null),
        rating('FR-06', 2, '2026-01-19T00:00:00Z'),
        rating('FR-07', 3),
        rating('FR-08', 5),
      ],
      NOW
    );
    expect([...rows.keys()]).toEqual(['FR-03', 'FR-07', 'FR-08']);
    expect([...idsByLevel(rows)]).toEqual([
      [3, ['FR-03', 'FR-07']],
      [5, ['FR-08']],
    ]);
  });
  it('counts the regions with no distinct rating as covered: they have a bulletin', () => {
    expect([...currentIds([rating('FR-04', null), rating('FR-06', 2, '2026-01-19T00:00:00Z')], NOW)]).toEqual([
      'FR-04',
    ]);
  });
});

describe('hiddenIds', () => {
  it('hides the MeteoMont overlays that have nothing current, unless a service covers them', () => {
    const ids = ['FR-03', 'IT-MeteoMont-1', 'IT-MeteoMont-2', 'IT-MeteoMont-3'];
    expect(hiddenIds(ids, new Set(['IT-MeteoMont-1']), new Set(['IT-MeteoMont-2']))).toEqual(['IT-MeteoMont-3']);
    // the services not known yet
    expect(hiddenIds(ids, new Set(['IT-MeteoMont-1']), null)).toEqual(['IT-MeteoMont-2', 'IT-MeteoMont-3']);
  });
});

describe('interiorPoint', () => {
  const square = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
    [0, 0],
  ];
  it('is in a convex polygon the middle of it', () => {
    expect(interiorPoint({ type: 'Polygon', coordinates: [square] })).toEqual([2, 2]);
  });
  it('is inside a polygon whose centroid is outside it', () => {
    // a U: the bar at the bottom, two arms; the centroid is in the notch
    const u = [
      [0, 0],
      [6, 0],
      [6, 6],
      [4, 6],
      [4, 1],
      [2, 1],
      [2, 6],
      [0, 6],
      [0, 0],
    ];
    const [x, y] = interiorPoint({ type: 'Polygon', coordinates: [u] })!;
    expect(y).toBe(3);
    // in an arm, not in the notch (2 to 4)
    expect(x < 2 || x > 4).toBe(true);
  });
  it('avoids the holes', () => {
    const hole = [
      [1, 1],
      [3, 1],
      [3, 3],
      [1, 3],
      [1, 1],
    ];
    const [x] = interiorPoint({ type: 'Polygon', coordinates: [square, hole] })!;
    expect(x < 1 || x > 3).toBe(true);
  });
  it('is that of the largest polygon of a multipolygon', () => {
    const small = [
      [10, 10],
      [11, 10],
      [11, 11],
      [10, 11],
      [10, 10],
    ];
    expect(interiorPoint({ type: 'MultiPolygon', coordinates: [[small], [square]] })).toEqual([2, 2]);
  });
  it('is nothing for something that is not a polygon', () => {
    expect(interiorPoint({ type: 'Point', coordinates: [0, 0] })).toBeUndefined();
    expect(interiorPoint(null)).toBeUndefined();
  });
});
