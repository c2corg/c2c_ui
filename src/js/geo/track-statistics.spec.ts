// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  clampTo90th,
  computeKeyFigures,
  computeProfile,
  detectPauses,
  elevationOf,
  elevationTurningPoints,
  PAUSE_MIN_DURATION,
  smoothArray,
  terrainSamplePoints,
  terrainSlopes,
} from './track-statistics';

import { fromLonLat } from '@/js/geo/projection';

// metres to degrees, around the start of the fixture
const START = [7, 46];
const M_LAT = 1 / 111195;
const M_LON = M_LAT / Math.cos((46 * Math.PI) / 180);

// a point `north` and `east` metres from the start, in EPSG:3857 as in the geometries of the API
function point(north: number, east: number, ele: number, time?: number): number[] {
  const [x, y] = fromLonLat([START[0] + east * M_LON, START[1] + north * M_LAT]);
  return time === undefined ? [x, y, ele] : [x, y, ele, 1_700_000_000 + time];
}

/**
 * The fixture track, a point a minute:
 *
 * - A climb of 500 m in 1 h, 2 km to the north (33 m/min);
 * - A pause of 20 min at the top, four points 5 min apart a few metres from each other (a simplified track);
 * - A descent of 500 m in 30 min, 1.8 km further north (60 m/min), with a gap of 6 min while walking (no pause).
 */
function fixture(withTime = true): number[][] {
  const coords: number[][] = [];
  for (let min = 0; min <= 60; min++) {
    coords.push(point((2000 * min) / 60, 0, 1000 + (500 * min) / 60, withTime ? min * 60 : undefined));
  }
  for (const [min, east] of [
    [65, 3],
    [70, -2],
    [75, 2],
    [80, 0],
  ]) {
    coords.push(point(2000, east, 1500, withTime ? min * 60 : undefined));
  }
  for (let min = 1; min <= 30; min++) {
    if (min > 10 && min < 16) continue; // the gap
    coords.push(point(2000 + 60 * min, 0, 1500 - (500 * min) / 30, withTime ? (80 + min) * 60 : undefined));
  }
  return coords;
}

describe('computeProfile', () => {
  it('finds the pause at the top, not the gap while walking', () => {
    const profile = computeProfile([fixture()]);
    expect(profile.hasTime).toBe(true);
    expect(profile.pauses).toHaveLength(1);
    const [pause] = profile.pauses;
    expect(pause.duration).toBe(20 * 60);
    expect(profile.times[pause.start]! - profile.times[0]!).toBe(60 * 60);
  });

  it('counts the time without the pauses', () => {
    const profile = computeProfile([fixture()]);
    const last = profile.distances.length - 1;
    expect(profile.cumulativeTime[last]).toBe(110 * 60);
    expect(profile.cumulativeMovingTime[last]).toBe(90 * 60);
    // the time stops during the pause
    const { start, end } = profile.pauses[0];
    expect(profile.cumulativeMovingTime[end]).toBe(profile.cumulativeMovingTime[start]);
  });

  it('computes the speeds, none during the pause', () => {
    const profile = computeProfile([fixture()], 0);
    // the climb: 2 km/h and 500 m/h; the descent: 3.6 km/h and -1000 m/h
    expect(profile.speeds[10]).toBeCloseTo(2, 1);
    expect(profile.verticalSpeeds[10]).toBeCloseTo(500, 0);
    expect(profile.speeds[70]).toBeCloseTo(3.6, 1);
    expect(profile.verticalSpeeds[70]).toBeCloseTo(-1000, 0);
    const { start, end } = profile.pauses[0];
    expect(profile.speeds.slice(start + 1, end + 1).every((speed) => speed === null)).toBe(true);
    // the slope of the climb: atan(500 / 2000)
    expect(profile.slopes[10]).toBeCloseTo(14.04, 1);
  });

  it('does not count the gap between the lines of a MultiLineString', () => {
    const line = fixture(false);
    const profile = computeProfile([line.slice(0, 65), line.slice(65)]);
    const single = computeProfile([line]);
    const last = profile.distances.length - 1;
    // the gap: from the top to the start of the descent, 60 m
    expect(single.distances[last] - profile.distances[last]).toBeCloseTo(0.06, 2);
  });

  it('takes a gap of the recording without moving for a pause (as eslope)', () => {
    const coords = [
      point(0, 0, 1000, 0),
      point(30, 0, 1000, 60),
      point(32, 0, 1000, 60 + 600),
      point(90, 0, 1000, 720),
    ];
    const profile = computeProfile([coords]);
    expect(profile.pauses).toEqual([{ start: 1, end: 2, duration: 600 }]);
  });
});

describe('computeProfile without the pauses', () => {
  it('gives the same distance, climbs and total time, and looks for no pause', () => {
    const lines = [fixture()];
    const full = computeKeyFigures(computeProfile(lines));
    const quick = computeProfile(lines, undefined, { pauses: false });

    expect(quick.pauses).toEqual([]);
    expect(computeProfile(lines).pauses).toHaveLength(1);
    expect(computeKeyFigures(quick)).toMatchObject({
      distance: full.distance,
      heightDiffUp: full.heightDiffUp,
      heightDiffDown: full.heightDiffDown,
      totalTime: full.totalTime,
    });
  });
});

describe('detectPauses on a long track', () => {
  it('finds the stops of a track of 20 000 points', () => {
    // a point a second: 30 min walked (1.5 m/s), then 10 min stopped, eight times
    const positions: number[][] = [];
    const times: number[] = [];
    let lon = 7;
    for (let i = 0; i < 20000; i++) {
      if (i % 2400 < 1800) lon += 2e-5;
      positions.push([lon, 46]);
      times.push(i);
    }

    const pauses = detectPauses(positions, times);

    expect(pauses).toHaveLength(8);
    pauses.forEach((pause) => expect(pause.duration).toBeGreaterThanOrEqual(PAUSE_MIN_DURATION));
  });
});

describe('computeKeyFigures', () => {
  it('computes the figures of a track with time', () => {
    const figures = computeKeyFigures(computeProfile([fixture()]));
    expect(figures.distance).toBeCloseTo(3.8, 1);
    expect(figures.heightDiffUp).toBeCloseTo(500, 6);
    expect(figures.heightDiffDown).toBeCloseTo(500, 6);
    expect(figures.totalTime).toBe(110 * 60);
    expect(figures.movingTime).toBe(90 * 60);
    expect(figures.pauseCount).toBe(1);
    expect(figures.pauseTime).toBe(20 * 60);
    // 500 m in 1 h up, 500 m in 30 min down
    expect(figures.climbRate).toBeCloseTo(500, 6);
    expect(figures.descentRate).toBeCloseTo(1000, 6);
  });

  it('counts no climb nor descent across the gap between the lines of a MultiLineString', () => {
    const low = [point(0, 0, 1000), point(500, 0, 1000)];
    const high = [point(1000, 0, 2000), point(1500, 0, 2000)];
    const figures = computeKeyFigures(computeProfile([low, high]));
    expect(figures.heightDiffUp).toBe(0);
    expect(figures.heightDiffDown).toBe(0);
    // within each line, as before
    const climbs = computeKeyFigures(computeProfile([low.concat([point(600, 0, 1100)]), high]));
    expect(climbs.heightDiffUp).toBe(100);
  });

  it('times the climb and the descent without the flat parts between them', () => {
    // 100 m up in 10 min, 1 h on the flat, 100 m down in 10 min
    const coords = [
      point(0, 0, 1000, 0),
      point(500, 0, 1100, 600),
      point(5500, 0, 1100, 4200),
      point(6000, 0, 1000, 4800),
    ];
    const figures = computeKeyFigures(computeProfile([coords]));
    expect(figures.climbRate).toBeCloseTo(600, 6);
    expect(figures.descentRate).toBeCloseTo(600, 6);
  });

  it('has no time figures without timestamps', () => {
    const profile = computeProfile([fixture(false)]);
    expect(profile.hasTime).toBe(false);
    const figures = computeKeyFigures(profile);
    expect(figures.heightDiffUp).toBeCloseTo(500, 6);
    expect(figures).toMatchObject({
      totalTime: null,
      movingTime: null,
      pauseCount: null,
      pauseTime: null,
      climbRate: null,
      descentRate: null,
    });
  });
});

describe('elevationTurningPoints', () => {
  it('ignores the noise below the threshold', () => {
    const elevations = [1000, 1004, 985, 1050, 1046, 1052, 1100, 1095, 1020, 1023, 1018];
    expect(elevationTurningPoints(elevations, 10)).toEqual([0, 2, 6, 10]);
  });

  it('skips the missing elevations', () => {
    expect(elevationTurningPoints([null, 1000, null, 1100, 1000], 10)).toEqual([1, 3, 4]);
  });
});

describe('detectPauses', () => {
  it('merges the stops one after the other', () => {
    const positions = [
      [7, 46],
      [7, 46],
      [7, 46.0001],
      [7, 46.0001],
    ];
    expect(detectPauses(positions, [0, 300, 600, 900])).toEqual([{ start: 0, end: 3, duration: 900 }]);
  });

  it('is not a climb up a face, slow and barely moving on the map', () => {
    // a climbing route: 10 m east and 30 m up every 20 minutes
    const positions = Array.from({ length: 6 }, (_, i) => [7 + i * 10 * M_LON, 46]);
    const times = positions.map((_, i) => i * 1200);
    const elevations = positions.map((_, i) => 1800 + i * 30);
    expect(detectPauses(positions, times)).toHaveLength(1);
    expect(detectPauses(positions, times, elevations)).toEqual([]);
  });

  it('keeps the drift of the elevation at rest', () => {
    const positions = [
      [7, 46],
      [7, 46],
      [7, 46.0001],
      [7, 46.0001],
    ];
    expect(detectPauses(positions, [0, 600, 1200, 1800], [2000, 2008, 1995, 2010])).toEqual([
      { start: 0, end: 3, duration: 1800 },
    ]);
  });

  it('bounds the elevation from where the track stopped', () => {
    // 30 m walked in a minute, then two stops of 10 minutes, 30 m lower than where the track stopped
    const positions = [
      [7, 46],
      [7 + 30 * M_LON, 46],
      [7 + 30 * M_LON, 46],
      [7 + 30 * M_LON, 46],
    ];
    expect(detectPauses(positions, [0, 60, 660, 1260], [1000, 1015, 985, 985])).toEqual([
      { start: 2, end: 3, duration: 600 },
    ]);
  });

  it('does not join stops when the track rose too high in between', () => {
    const positions = [
      [7, 46],
      [7, 46],
      [7, 46],
      [7, 46],
    ];
    expect(detectPauses(positions, [0, 600, 1200, 1800], [1000, 1010, 1020, 1005])).toEqual([
      { start: 0, end: 1, duration: 600 },
      { start: 1, end: 3, duration: 1200 },
    ]);
  });

  it('does not join the stops of a slow climb', () => {
    // a stop, then 20 m higher another one, right after
    const positions = [
      [7, 46],
      [7, 46],
      [7, 46],
      [7, 46],
    ];
    expect(detectPauses(positions, [0, 600, 1200, 1800], [2000, 2005, 2025, 2030])).toEqual([
      { start: 0, end: 1, duration: 600 },
      { start: 2, end: 3, duration: 600 },
    ]);
  });
});

describe('smoothArray and clampTo90th', () => {
  it('averages the neighbours, without the missing values', () => {
    expect(smoothArray([1, null, 3, 5], 1)).toEqual([1, null, 4, 4]);
  });

  it('clamps the spikes', () => {
    const data = [...Array.from({ length: 20 }, (_, i) => i + 1), 100, -100];
    const clamped = clampTo90th(data);
    expect(Math.max(...(clamped as number[]))).toBe(20);
    expect(Math.min(...(clamped as number[]))).toBe(-20);
  });
});

describe('terrain slope', () => {
  it('is the slope of a plane', () => {
    // a plane rising 1 m for 2 m to the east, flat to the north
    const positions = [[7, 46]];
    const points = terrainSamplePoints(positions, 25);
    const samples = [];
    for (let i = 0; i < points.length; i += 2) {
      const east = (points[i] - 7) / M_LON;
      samples.push(east / 2);
    }
    expect(terrainSlopes(samples, 25)[0]).toBeCloseTo(26.57, 1);
  });

  it('has none where the terrain is missing', () => {
    expect(terrainSlopes([1, 2, NaN, 3])).toEqual([null]);
  });
});

describe('elevationOf', () => {
  it('is none for 0 (a GPS point without elevation) and beyond the highest summits (a time read as one)', () => {
    expect(elevationOf([0, 0, 1234])).toBe(1234);
    expect(elevationOf([0, 0, -12])).toBe(-12);
    expect(elevationOf([0, 0, 0])).toBeNull();
    expect(elevationOf([0, 0, 1767268800])).toBeNull();
    expect(elevationOf([0, 0])).toBeNull();
  });

  it('leaves the points without elevation out of the climbs of a track', () => {
    const line = [1000, 0, 1100].map((z, i) => [...fromLonLat([6.8, 45.9 + i * 0.001]), z]);

    expect(computeProfile([line]).elevations).toEqual([1000, null, 1100]);
    expect(computeKeyFigures(computeProfile([line])).heightDiffUp).toBe(100);
  });
});
