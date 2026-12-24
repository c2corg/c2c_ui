// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { areaPath, extremes, linePath, nearestIndex, parisMidnights, runs } from './weather-chart';

const HOUR = 60 * 60 * 1000;
const hours = (...values: number[]) => values.map((value) => value * HOUR);
const valuesOf = (all: ReturnType<typeof runs>) => all.map((run) => run.map((sample) => sample.value));

describe('the geometry of the weather charts', () => {
  it('ends a run at a missing value, never taken for zero', () => {
    expect(valuesOf(runs(hours(0, 1, 2, 3, 4), [1, 2, null, 0, 4]))).toEqual([
      [1, 2],
      [0, 4],
    ]);
    expect(runs(hours(0, 1), [null, null])).toEqual([]);
  });

  it('ends a run where times are missing', () => {
    expect(valuesOf(runs(hours(0, 1, 2, 6, 7), [1, 2, 3, 4, 5]))).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    // the usual step of the provider: 30 minutes for ARPA
    expect(valuesOf(runs(hours(0, 0.5, 1, 2, 2.5), [1, 2, 3, 4, 5]))).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
  });

  it('finds the lowest and highest values, the first time they were reached', () => {
    const [run] = runs(hours(0, 1, 2, 3), [3, 1, 1, 2]);
    expect(extremes(run)).toEqual({ min: { time: HOUR, value: 1 }, max: { time: 0, value: 3 } });
    expect(extremes([])).toBeNull();
  });

  it('finds the midnights of France, across a change of time', () => {
    const midnights = (start: string, end: string) =>
      parisMidnights(Date.parse(start), Date.parse(end)).map((time) => new Date(time).toISOString());
    expect(midnights('2026-12-20T12:00:00Z', '2026-12-22T12:00:00Z')).toEqual([
      '2026-12-20T23:00:00.000Z',
      '2026-12-21T23:00:00.000Z',
    ]);
    expect(midnights('2026-03-28T12:00:00Z', '2026-03-30T12:00:00Z')).toEqual([
      '2026-03-28T23:00:00.000Z',
      '2026-03-29T22:00:00.000Z',
    ]);
  });

  it('draws the line of a run and the area under it, and finds the sample nearest a time', () => {
    const run = [
      { time: 1, value: 2 },
      { time: 3, value: 4 },
    ];
    const same = (value: number) => value;
    expect(linePath(run, same, same)).toBe('M1.0,2.0L3.0,4.0');
    expect(areaPath(run, same, same)).toBe('M1.0,2.0L3.0,4.0L3.0,0.0L1.0,0.0Z');
    expect(nearestIndex([0, 10, 20], 14)).toBe(1);
  });
});
