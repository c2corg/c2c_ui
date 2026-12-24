// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { prominences, shownTime, trackTimePoints, type TrackTimePoint } from './track-times';

import { fromLonLat } from '@/js/geo/projection';

// 8:00 on 2026-08-14 in Chamonix (UTC+2)
const START = Date.UTC(2026, 7, 14, 6) / 1000;
// metres east of a point of Chamonix, in degrees of longitude
const EAST = 1 / (111320 * Math.cos((45.9 * Math.PI) / 180));

/**
 * A track along a line west to east, from steps [metres east from the start, elevation, minutes from the start]: a
 * point every 20 m in between, the elevation and time interpolated
 */
function track(steps: [number, number, number][], times = true): number[][] {
  const coords: number[][] = [];
  steps.forEach(([x, z, t], k) => {
    const [x0, z0, t0] = steps[k - 1] ?? [x, z, t];
    const count = Math.max(1, Math.round(Math.abs(x - x0) / 20));
    for (let i = k ? 1 : 0; i <= count; i++) {
      const f = i / count;
      const [px, py] = fromLonLat([6.8 + (x0 + (x - x0) * f) * EAST, 45.9]);
      const point = [px, py, z0 + (z - z0) * f];
      if (times) point.push(START + (t0 + (t - t0) * f) * 60);
      coords.push(point);
    }
  });
  return coords;
}

// the label of a point: its kind and the times it shows (minutes from the start)
const labels = (points: TrackTimePoint[]) =>
  points.map((point) => [point.kind, ...point.visits.map((visit) => Math.round((shownTime(visit) - START) / 60))]);

describe('prominences', () => {
  it('measures how far the track goes down from a summit before going higher, on its lower side', () => {
    // start, summit 2000, col 1700, summit 2100, end
    expect(prominences([1000, 2000, 1700, 2100, 900])).toEqual([0, 300, 300, 1100, 0]);
  });
});

describe('trackTimePoints', () => {
  it('labels the start and end at the same car park once, and the summit, with the time it was left', () => {
    // up 1000 m in 3 h, 15 minutes at the summit (a few metres around it), down in 2 h
    const coords = track([
      [0, 1000, 0],
      [3000, 2000, 180],
      [3010, 2000, 195],
      [0, 1000, 315],
    ]);

    expect(labels(trackTimePoints([coords]))).toEqual([
      // out of 50 m around it 2 minutes after the pause
      ['start', 0, 315],
      ['high', 197],
    ]);
  });

  it('ignores the bumps of a ridge', () => {
    const coords = track([
      [0, 1000, 0],
      [2000, 1800, 120],
      [2300, 1740, 130],
      [2600, 1820, 140],
      [2900, 1760, 150],
      [3200, 2000, 170],
      [6000, 900, 300],
    ]);

    expect(labels(trackTimePoints([coords]))).toEqual([
      ['start', 0],
      ['high', 170],
      ['end', 300],
    ]);
  });

  it('labels the col between two summits of a traverse, and an end apart from the start', () => {
    const coords = track([
      [0, 1000, 0],
      [3000, 2000, 180],
      [4000, 1600, 220],
      [5000, 2100, 290],
      [8000, 900, 400],
    ]);

    expect(labels(trackTimePoints([coords]))).toEqual([
      ['start', 0],
      ['high', 180],
      ['low', 220],
      ['high', 290],
      ['end', 400],
    ]);
  });

  it('gives the times a summit was passed, on one label', () => {
    // to the summit, down to a col beyond, back over the summit to the car park
    const coords = track([
      [0, 1000, 0],
      [3000, 2000, 180],
      [4000, 1700, 210],
      [3000, 2000, 260],
      [0, 1000, 380],
    ]);

    expect(labels(trackTimePoints([coords]))).toEqual([
      ['start', 0, 380],
      ['high', 180, 260],
      ['low', 210],
    ]);
  });

  it('labels no summit or low too near the start', () => {
    // a prominent knoll and its foot 150 and 250 m from the start, then the summit
    const coords = track([
      [0, 1000, 0],
      [150, 1350, 10],
      [250, 1000, 16],
      [3000, 2000, 180],
      [6000, 900, 300],
    ]);

    expect(labels(trackTimePoints([coords]))).toEqual([
      ['start', 0],
      ['high', 180],
      ['end', 300],
    ]);
  });

  it('reads times in milliseconds', () => {
    const coords = track([
      [0, 1000, 0],
      [3000, 2000, 180],
      [0, 1000, 300],
    ]).map((coord) => [...coord.slice(0, 3), coord[3] * 1000]);

    expect(labels(trackTimePoints([coords]))).toEqual([
      ['start', 0, 300],
      ['high', 180],
    ]);
  });

  it('labels nothing without times', () => {
    const coords = track(
      [
        [0, 1000, 0],
        [3000, 2000, 180],
      ],
      false
    );

    expect(trackTimePoints([coords])).toEqual([]);
    expect(trackTimePoints([])).toEqual([]);
  });

  it('labels a flat track at its start and end only', () => {
    const coords = track([
      [0, 1000, 0],
      [3000, 1030, 60],
    ]);

    expect(labels(trackTimePoints([coords]))).toEqual([
      ['start', 0],
      ['end', 60],
    ]);
  });
});
