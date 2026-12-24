// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { Panorama, SeenPeak } from './panorama';
import {
  cameraTerrainOf,
  crestSegments,
  DARK_PALETTE,
  drawTerrain,
  labelHit,
  LIGHT_PALETTE,
  placePeaks,
  RELIEF,
  ridgeLines,
  terrainGreys,
  skyEdges,
  type View,
  xOf,
  yOf,
} from './panorama-draw';
import type { PathSample } from './sun-position';

const RAD = Math.PI / 180;
const view: View = { width: 400, height: 200, azimuth: Math.PI, angle: 0, scale: 400 / (40 * RAD) };

// 360 columns, the skyline at 10° from 90° to 180° (a ridge 5 km away), 0° elsewhere (a plain 1 km away)
function panorama(): Panorama {
  const columns = 360;
  const offsets = new Uint32Array(columns + 1);
  const angles: number[] = [];
  const distances: number[] = [];
  const skyline = new Float32Array(columns);
  for (let c = 0; c < columns; c++) {
    offsets[c] = angles.length;
    const high = c >= 90 && c < 180;
    angles.push(-5 * RAD, high ? 10 * RAD : 0);
    distances.push(100, high ? 5000 : 1000);
    skyline[c] = angles[angles.length - 1];
  }
  offsets[columns] = angles.length;
  const crests = Uint8Array.from(angles, (_, k) => k % 2);
  return {
    lon: 0,
    lat: 45,
    eye: 0,
    columns,
    offsets,
    angles: Float32Array.from(angles),
    distances: Float32Array.from(distances),
    crests,
    skyline,
    // flat
    normals: new Int8Array(2 * angles.length),
  };
}

describe('panorama view', () => {
  it('places the directions around the middle, the short way round', () => {
    expect(xOf(view, Math.PI)).toBe(200);
    expect(xOf(view, Math.PI + 10 * RAD)).toBeCloseTo(300, 6);
    const north = { ...view, azimuth: 0 };
    expect(xOf(north, 350 * RAD)).toBeCloseTo(100, 6);
    expect(yOf(view, 10 * RAD)).toBeCloseTo(0, 6);
  });

  it('draws the sky above the skyline and the terrain under it', () => {
    const image = { data: new Uint8ClampedArray(400 * 200 * 4), width: 400, height: 200 } as ImageData;
    drawTerrain(panorama(), view, image, DARK_PALETTE);
    const pixel = (x: number, y: number) => image.data[(y * 400 + x) * 4];
    // at 160°, the ridge at 10° is the top of the view: no sky; at 200°, the plain at 0°: the middle of the view
    expect(pixel(0, 50)).toBeGreaterThan(40);
    expect(pixel(399, 50)).toBe(34);
    expect(pixel(399, 150)).toBeGreaterThan(40);
  });

  it('lights the slopes facing the left of each direction, the same way whatever the direction', () => {
    const data = panorama();
    // the first point of two columns, a quarter of a turn apart: its slope faces the left of the view, then the right
    const tilt = Math.round(0.5 * 127);
    const facing = (c: number, side: 1 | -1) => {
      const azimuth = ((c + 0.5) / data.columns) * 2 * Math.PI - (side * Math.PI) / 2;
      const k = data.offsets[c];
      data.normals[2 * k] = Math.round(Math.sin(azimuth) * tilt);
      data.normals[2 * k + 1] = Math.round(Math.cos(azimuth) * tilt);
      return k;
    };
    const [leftA, rightA, leftB] = [facing(10, 1), facing(11, -1), facing(100, 1)];
    const flat = terrainGreys(data, LIGHT_PALETTE);
    const greys = terrainGreys(data, LIGHT_PALETTE, RELIEF);
    expect(greys[leftA]).toBeGreaterThan(greys[rightA]);
    expect(greys[rightA]).toBeLessThan(flat[rightA]);
    // in another direction, the same slope against the view, the same grey (both 100 m away)
    expect(greys[leftB]).toBe(greys[leftA]);
  });

  it('joins the crests of the same ridge from one column to the next', () => {
    const segments = crestSegments(panorama(), view);
    // the 40 columns in view and one more on each side: one crest each
    expect(segments.length).toBeGreaterThanOrEqual(40);
    const plain = segments.filter((segment) => segment.x1 > 210 && segment.x2 < 390);
    expect(plain.every((segment) => Math.abs(segment.y1 - 100) < 1e-6 && Math.abs(segment.y2 - 100) < 1e-6)).toBe(true);
    // the ridge 5 km away is fainter than the plain 1 km away
    const ridge = segments.find((segment) => segment.x2 < 190)!;
    expect(ridge.alpha).toBeLessThan(plain[0].alpha);
  });
});

describe('sky edges', () => {
  it('finds when the body comes out of the ridge and goes behind the plain, and the span in between', () => {
    // the body goes from the east to the west, at 5° then down to -5°
    const start = new Date(2026, 0, 1, 8).getTime();
    const path: PathSample[] = Array.from({ length: 181 }, (_, i) => ({
      date: new Date(start + i * 60_000),
      azimuth: (90 + i) * RAD,
      altitude: (i < 120 ? 5 : 5 - (i - 120) / 6) * RAD,
    }));
    const { edges, spans } = skyEdges(panorama(), path);
    expect(edges.map((edge) => edge.up)).toEqual([true, false]);
    // out of the ridge at 180° (minute 90), behind the plain when it goes under 0° (minute 150)
    expect(edges[0].date.getTime() - start).toBeCloseTo(89.5 * 60_000, -5);
    expect(edges[1].date.getTime() - start).toBeCloseTo(150 * 60_000, -5);
    expect(spans).toEqual([{ start: edges[0].date, end: edges[1].date }]);
  });
});

describe('peak names', () => {
  const peak = (title: string, degrees: number, elevation: number, type = 'summit'): SeenPeak => ({
    id: degrees,
    title,
    type,
    elevation,
    lon: 0,
    lat: 0,
    azimuth: degrees * RAD,
    angle: 0,
    distance: 1000,
  });

  it('names the summits first, the highest first, apart from each other, and none out of view', () => {
    const placed = placePeaks(
      [peak('low', 180, 2000), peak('high', 180.5, 3000), peak('pass', 190, 3500, 'pass'), peak('behind', 0, 4000)],
      view,
      20
    );
    expect(placed.map((p) => p.title)).toEqual(['high', 'pass']);
  });

  it('keeps the name of the peak chosen when a higher one comes closer', () => {
    const placed = placePeaks([peak('low', 180, 2000), peak('high', 180.5, 3000)], view, 20, 180);
    expect(placed.map((p) => p.title)).toEqual(['low']);
  });
});

describe('name hit', () => {
  // a name 100 px long over its line up to y 200, slanted 60° up to the right
  const label = { id: 1, x: 100, top: 200, width: 100 };
  const options = { slant: 60 * RAD, gap: 4, height: 13, margin: 6 };
  // a point along the baseline of the text, and above it (across, towards the top of its letters: up to the left)
  const along = (s: number, above = 0): [number, number] => [
    100 + s * Math.cos(60 * RAD) - above * Math.sin(60 * RAD),
    196 - s * Math.sin(60 * RAD) - above * Math.cos(60 * RAD),
  ];

  it('is on the text, along all its length and in the height of its letters', () => {
    for (const s of [0, 50, 100]) expect(labelHit(label, ...along(s, 6), options)).toBe(true);
    expect(labelHit(label, ...along(50, 0), options)).toBe(true);
  });

  it('is not on the line down to the summit', () => {
    expect(labelHit(label, 102, 250, options)).toBe(false);
  });

  it('is not beside the text, nor beyond it, nor on its mirror up to the left', () => {
    expect(labelHit(label, ...along(130, 6), options)).toBe(false);
    expect(labelHit(label, ...along(50, 40), options)).toBe(false);
    expect(labelHit(label, ...along(50, -30), options)).toBe(false);
    expect(labelHit(label, 100 - 50 * Math.cos(60 * RAD), 196 - 50 * Math.sin(60 * RAD), options)).toBe(false);
  });

  it('keeps the ridge lines for the camera view: the crests only, each one joined to the same ridge in the next column', () => {
    const ridges = ridgeLines(panorama());
    // one crest a column (the second point seen, the first one is no crest)
    expect(ridges.offsets[0]).toBe(0);
    expect(ridges.offsets[360]).toBe(360);
    expect(ridges.angles[100] / RAD).toBeCloseTo(10);
    expect(ridges.distances[100]).toBe(5000);
    // the ridge 5 km away goes on to the next column, not from its last column to the plain 1 km away
    expect(ridges.next[100]).toBe(101);
    expect(ridges.next[179]).toBe(-1);
    expect(ridges.next[89]).toBe(-1);
    // round the turn: the last column to the first one
    expect(ridges.next[359]).toBe(0);
  });

  it('leaves out of the ridge lines the bumps of a plain, a few columns wide', () => {
    const data = panorama();
    // a bump 3 km away across 5 columns only, under the plain 1 km away of columns 10 to 14
    const offsets = new Uint32Array(data.columns + 1);
    const [angles, distances, crests]: number[][] = [[], [], []];
    for (let c = 0; c < data.columns; c++) {
      offsets[c] = angles.length;
      for (let k = data.offsets[c]; k < data.offsets[c + 1]; k++) {
        angles.push(data.angles[k]);
        distances.push(data.distances[k]);
        crests.push(data.crests[k]);
        if (c >= 10 && c < 15 && k === data.offsets[c]) {
          angles.push(-2 * RAD);
          distances.push(3000);
          crests.push(1);
        }
      }
    }
    offsets[data.columns] = angles.length;
    const ridges = ridgeLines({
      ...data,
      offsets,
      angles: Float32Array.from(angles),
      distances: Float32Array.from(distances),
      crests: Uint8Array.from(crests),
    });
    expect([...ridges.distances.subarray(ridges.offsets[10], ridges.offsets[15])]).not.toContain(3000);
    // the plain and the ridge stay, one crest a column
    expect(ridges.offsets[360]).toBe(360);
  });

  it('counts a ridge across the north as one ridge', () => {
    const data = panorama();
    // a ridge 3 km away from column 354 to column 5 (12 columns, 6 either side of the north), under the plain
    const across = (c: number) => c >= 354 || c < 6;
    const offsets = new Uint32Array(data.columns + 1);
    const [angles, distances, crests]: number[][] = [[], [], []];
    for (let c = 0; c < data.columns; c++) {
      offsets[c] = angles.length;
      for (let k = data.offsets[c]; k < data.offsets[c + 1]; k++) {
        angles.push(data.angles[k]);
        distances.push(data.distances[k]);
        crests.push(data.crests[k]);
        if (across(c) && k === data.offsets[c]) {
          angles.push(-2 * RAD);
          distances.push(3000);
          crests.push(1);
        }
      }
    }
    offsets[data.columns] = angles.length;
    const ridges = ridgeLines({
      ...data,
      offsets,
      angles: Float32Array.from(angles),
      distances: Float32Array.from(distances),
      crests: Uint8Array.from(crests),
    });
    const ridgeAt = (c: number) => [...ridges.distances.subarray(ridges.offsets[c], ridges.offsets[c + 1])];
    expect(ridgeAt(355)).toContain(3000);
    expect(ridgeAt(2)).toContain(3000);
    expect(ridgeAt(100)).not.toContain(3000);
  });

  it('gives the camera view the skyline and the ridge lines, not the shaded terrain', () => {
    const terrain = cameraTerrainOf(panorama());
    expect(Object.keys(terrain).sort()).toEqual(['columns', 'eye', 'lat', 'lon', 'ridges', 'skyline']);
  });
});
