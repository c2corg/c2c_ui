import { describe, expect, it } from 'vitest';

import { busynessOf, medianFrequentation, periods, whenToGo } from './when-to-go';

import type { RouteCrowding } from '@/js/apis/c2c/schemas';

// a month: its outings, and the answers quiet, some, crowded, overcrowded
const month = (number: number, outings: number, answers: number[], inSeason = true) => ({
  month: number,
  outings,
  frequentation: { quiet: answers[0]!, some: answers[1]!, crowded: answers[2]!, overcrowded: answers[3]! },
  in_season: inSeason,
});

const crowding = (months: RouteCrowding['months'], rank: number | null = 0.9): RouteCrowding => ({
  outings: months.reduce((sum, m) => sum + m.outings, 0),
  rated: 100,
  rank,
  months,
});

describe('medianFrequentation', () => {
  it('is what more than half of the answers reach', () => {
    // the Cosmiques in June and in September, Chamechaude in April
    expect(medianFrequentation({ quiet: 3, some: 19, crowded: 15, overcrowded: 49 })).toBe('overcrowded');
    expect(medianFrequentation({ quiet: 0, some: 15, crowded: 17, overcrowded: 9 })).toBe('crowded');
    expect(medianFrequentation({ quiet: 1, some: 13, crowded: 4, overcrowded: 2 })).toBe('some');
  });

  it('needs 5 answers', () => {
    expect(medianFrequentation({ quiet: 4, some: 0, crowded: 0, overcrowded: 0 })).toBeNull();
  });

  it('gives a tie to the more crowded', () => {
    // the Cosmiques in August: half of the answers overcrowded
    expect(medianFrequentation({ quiet: 0, some: 5, crowded: 14, overcrowded: 19 })).toBe('overcrowded');
  });
});

describe('whenToGo', () => {
  it('recommends the months of the season when few people are met, in the colour of the answers', () => {
    const result = whenToGo(
      crowding([
        month(1, 142, [0, 17, 17, 17]),
        month(2, 109, [1, 6, 13, 22]),
        month(3, 77, [3, 4, 14, 14]),
        month(4, 56, [1, 13, 4, 2]),
        month(11, 24, [3, 1, 6, 4], false),
        month(12, 76, [2, 5, 6, 20]),
      ])
    )!;
    expect(result.recommended).toEqual([3]);
    expect(result.fewPeople).toBe(true);
    expect(result.months.map((m) => m.crowd)).toEqual([
      'crowded',
      'overcrowded',
      'crowded',
      'few',
      ...Array(6).fill('unknown'),
      // out of season: no colour
      'unknown',
      'overcrowded',
    ]);
    expect(result.months[0]!.height).toBe(1);
    expect(result.months[10]).toMatchObject({ outings: 24, height: 0, inSeason: false, frequentation: null });
  });

  it('else recommends the least crowded months, if some are less crowded than others', () => {
    const result = whenToGo(crowding([month(6, 139, [3, 19, 15, 49]), month(9, 70, [0, 15, 17, 9])]))!;
    expect(result.recommended).toEqual([8]);
    expect(result.fewPeople).toBe(false);
    const same = whenToGo(crowding([month(6, 50, [0, 0, 0, 10]), month(7, 50, [0, 0, 0, 10])]))!;
    expect(same.recommended).toEqual([]);
  });

  it('leaves the months with too few answers out of the recommendation', () => {
    const result = whenToGo(crowding([month(6, 50, [3, 0, 0, 0]), month(7, 50, [0, 0, 5, 5])]))!;
    expect(result.months[5]!.crowd).toBe('unknown');
    expect(result.recommended).toEqual([]);
  });

  it('has nothing to show for a route with few outings', () => {
    expect(whenToGo(crowding([], null))).toBeNull();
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
