// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { byStartTime, endTime, linesWithSeconds, pointTime, startTime } from './track-time';

describe('pointTime', () => {
  it('reads seconds, and milliseconds as seconds', () => {
    expect(pointTime([0, 0, 1000, 1796033604])).toBe(1796033604);
    expect(pointTime([0, 0, 1000, 1796033604000])).toBe(1796033604);
    expect(pointTime([0, 0, 1000, 1796033604.5])).toBe(1796033604.5);
  });

  it('has no time for 0, a bogus time or none', () => {
    expect(pointTime([0, 0, 1000, 0])).toBeNull();
    expect(pointTime([0, 0, 1000, 12345])).toBeNull();
    expect(pointTime([0, 0, 1000, NaN])).toBeNull();
    expect(pointTime([0, 0, 1000])).toBeNull();
  });
});

describe('linesWithSeconds', () => {
  it('gives the times of a track in milliseconds in seconds', () => {
    const lines = [
      [
        [1, 2, 1000, 1796033604000],
        [3, 4, 1100, 1796033664000],
      ],
    ];
    expect(linesWithSeconds(lines)).toEqual([
      [
        [1, 2, 1000, 1796033604],
        [3, 4, 1100, 1796033664],
      ],
    ]);
  });

  it('interpolates the points without time, across the lines, and extends the first and last times', () => {
    const lines = [
      [
        [0, 0, 1000, 0],
        [0, 0, 1000, 1600000000],
        [0, 0, 1000, 0],
      ],
      [
        [0, 0, 1000, 0],
        [0, 0, 1000, 1600000300],
        [0, 0, 1000, 0],
      ],
    ];
    expect(linesWithSeconds(lines)!.map((line) => line.map((coord) => coord[3]))).toEqual([
      [1600000000, 1600000000, 1600000100],
      [1600000200, 1600000300, 1600000300],
    ]);
  });

  it('is null without time', () => {
    expect(linesWithSeconds([[[0, 0, 1000]], [[0, 0, 1000, 1600000000]]])).toBeNull();
    expect(
      linesWithSeconds([
        [
          [0, 0, 1000, 1600000000],
          [0, 0, 1000, 0],
        ],
      ])
    ).toBeNull();
    expect(linesWithSeconds([])).toBeNull();
  });
});

describe('the start and end times of a line, and the order of the lines', () => {
  const line = (...times: number[]) => times.map((time, i) => [6, 45 + i * 0.01, 1000, time]);

  it('are the times of its first and last points, in seconds', () => {
    expect(startTime(line(1796033604, 1796037204))).toBe(1796033604);
    expect(endTime(line(1796033604000, 1796037204000))).toBe(1796037204);
    expect(startTime(line(0, 1796037204))).toBeNull();
    expect(endTime([])).toBeNull();
  });

  it('orders the lines by their start times when all have one, else keeps them as they are', () => {
    const [a, b] = [line(1796037204, 1796040804), line(1796033604000)];

    expect(byStartTime([a, b], startTime)).toEqual([b, a]);
    expect(byStartTime([a, line(0)], startTime)).toEqual([a, line(0)]);
  });
});
