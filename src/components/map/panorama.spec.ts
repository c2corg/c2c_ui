// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  angleOf,
  azimuthOf,
  columnOf,
  computePanorama,
  highestAround,
  seenPeaks,
  seenTrack,
  skylineOf,
  topsAround,
} from './panorama';

type Height = (lon: number, lat: number) => number;
const { terrain } = vi.hoisted(() => ({ terrain: { height: (() => 1000) as Height } }));
vi.mock('./map-3d-terrain', () => ({
  // pairs, or longitudes and latitudes one after the other
  sampleTerrain: (points: [number, number][] | Float64Array) =>
    Promise.resolve(
      points instanceof Float64Array
        ? Float64Array.from({ length: points.length / 2 }, (_, i) => terrain.height(points[2 * i], points[2 * i + 1]))
        : Float64Array.from(points, ([lon, lat]) => terrain.height(lon, lat))
    ),
}));

const [LON, LAT] = [6.35, 44.98];
const DEG = 180 / Math.PI;
// a ridge 2 km east of the point, 1000 m above it, and the plain at 1000 m elsewhere
const ridge: Height = (lon) => (Math.abs((lon - LON) * 111_195 * Math.cos(LAT / DEG) - 2000) < 100 ? 2000 : 1000);

describe('panorama', () => {
  beforeEach(() => {
    terrain.height = () => 1000;
  });

  it('moves a point to the top next to it, not up a higher one further, nor off a flat top', async () => {
    const metres = (lon: number, lat: number) => [(lon - LON) * 111_195 * Math.cos(LAT / DEG), (lat - LAT) * 111_195];
    // a top 30 m east of the point
    terrain.height = (lon, lat) => {
      const [east, north] = metres(lon, lat);
      return 2000 - Math.hypot(east - 30, north);
    };
    const [top] = await topsAround([[LON, LAT]], 14, 60);
    expect(metres(...top.point)[0]).toBeCloseTo(30, 0);
    expect(top.height).toBeCloseTo(2000, 0);
    // the terrain still rising at the edge of the radius: the slope of a higher top, the point stays
    terrain.height = (lon, lat) => 2000 + metres(lon, lat)[0];
    const [slope] = await topsAround([[LON, LAT]], 14, 60);
    expect(slope.point).toEqual([LON, LAT]);
    // a flat top: the point stays
    terrain.height = () => 2000;
    const [flat] = await topsAround([[LON, LAT]], 14, 60);
    expect(flat.point).toEqual([LON, LAT]);
    // no height at the point (a missing tile), one next to it
    terrain.height = (lon, lat) => {
      const [east, north] = metres(lon, lat);
      return Math.hypot(east, north) < 1 ? NaN : 2000 - Math.hypot(east - 30, north);
    };
    const [missing] = await topsAround([[LON, LAT]], 14, 60);
    expect(metres(...missing.point)[0]).toBeCloseTo(30, 0);
  });

  it('finds the column of a direction, all the way round', () => {
    const panorama = { columns: 360 };
    expect(columnOf(panorama, 0)).toBe(0);
    expect(columnOf(panorama, Math.PI)).toBe(180);
    expect(columnOf(panorama, -0.5 / DEG)).toBe(359);
    expect(columnOf(panorama, 2 * Math.PI + 1.5 / DEG)).toBe(1);
    expect(azimuthOf(panorama, 90) * DEG).toBeCloseTo(90.5, 6);
  });

  it('sees a plain under the horizontal, its skyline a crest', async () => {
    const panorama = await computePanorama({ lon: LON, lat: LAT, columns: 36, maxDistance: 20_000 });
    expect(panorama.eye).toBe(1002);
    expect(panorama.offsets).toHaveLength(37);
    for (let c = 0; c < 36; c++) {
      expect(panorama.skyline[c]).toBeLessThan(0);
      expect(panorama.crests[panorama.offsets[c + 1] - 1]).toBe(1);
    }
  });

  it('sees a ridge in the east: its height, and the plain hidden behind it', async () => {
    terrain.height = ridge;
    const panorama = await computePanorama({ lon: LON, lat: LAT, columns: 360, maxDistance: 20_000 });
    const east = columnOf(panorama, Math.PI / 2);
    // 998 m above the eye, about 2 km away
    expect(panorama.skyline[east] * DEG).toBeCloseTo(Math.atan2(998, 1950) * DEG, 0);
    const last = panorama.offsets[east + 1] - 1;
    expect(panorama.distances[last]).toBeGreaterThan(1800);
    expect(panorama.distances[last]).toBeLessThan(2200);
    // the west: the plain
    expect(panorama.skyline[columnOf(panorama, (3 * Math.PI) / 2)]).toBeLessThan(0);
  });

  it('names the peaks that no nearer terrain hides', async () => {
    terrain.height = ridge;
    const panorama = await computePanorama({ lon: LON, lat: LAT, columns: 360, maxDistance: 20_000 });
    const km = (east: number) => LON + (east * 1000) / (111_195 * Math.cos(LAT / DEG));
    const peaks = [
      { id: 1, title: 'on the ridge', type: 'summit', elevation: 2000, lon: km(2), lat: LAT },
      { id: 2, title: 'behind the ridge', type: 'summit', elevation: 1500, lon: km(8), lat: LAT },
      { id: 3, title: 'in the west', type: 'pass', elevation: 1000, lon: km(-5), lat: LAT },
      // in the corner of the box asked to the API, beyond the names
      { id: 4, title: 'too far', type: 'summit', elevation: 4000, lon: km(-25), lat: LAT + 25_000 / 111_195 },
    ];
    const seen = await seenPeaks(panorama, peaks);
    expect(seen.map((peak) => peak.title)).toEqual(['on the ridge', 'in the west']);
    expect(seen[0].azimuth * DEG).toBeCloseTo(90, 0);
    expect(angleOf(panorama, km(2), LAT, 2000).distance).toBeCloseTo(2000, -1);
    // the waypoints of a route: the hidden ones too, said so
    const all = await seenPeaks(panorama, peaks, undefined, true);
    expect(all.map(({ title, hidden }) => [title, !!hidden])).toEqual([
      ['on the ridge', false],
      ['behind the ridge', true],
      ['in the west', false],
    ]);
  });

  it('is seen from the highest terrain around the point when asked', async () => {
    // a top 60 m east of the point
    const top = LON + 60 / (111_195 * Math.cos(LAT / DEG));
    terrain.height = (lon, lat) =>
      3000 - Math.hypot((lon - top) * 111_195 * Math.cos(LAT / DEG), (lat - LAT) * 111_195);
    const [lon, lat] = await highestAround(LON, LAT, 150);
    expect((lon - top) * 111_195 * Math.cos(LAT / DEG)).toBeCloseTo(0, -1);
    expect(lat).toBeCloseTo(LAT, 6);
    const panorama = await computePanorama({ lon: LON, lat: LAT, columns: 36, maxDistance: 2000, snapRadius: 150 });
    expect(panorama.lon).toBeCloseTo(lon, 9);
    expect(panorama.eye).toBeGreaterThan(3000);
    // without: from the point itself
    expect((await computePanorama({ lon: LON, lat: LAT, columns: 36, maxDistance: 2000 })).lon).toBe(LON);
  });

  it('tells its progress, up to all of it', async () => {
    const progress: number[] = [];
    await computePanorama({ lon: LON, lat: LAT, columns: 36, maxDistance: 20_000 }, (done) => progress.push(done));
    expect(progress.length).toBeGreaterThan(2);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBeCloseTo(1);
  });

  it('keeps its skyline only for the camera view', async () => {
    const panorama = await computePanorama({ lon: LON, lat: LAT, columns: 36, maxDistance: 2000 });
    expect(Object.keys(skylineOf(panorama)).sort()).toEqual(['columns', 'eye', 'lat', 'lon', 'skyline']);
  });

  it('sees the points of a line on the terrain, those behind a ridge hidden', async () => {
    terrain.height = ridge;
    const panorama = await computePanorama({ lon: LON, lat: LAT, columns: 360, maxDistance: 20_000 });
    const km = (east: number) => LON + (east * 1000) / (111_195 * Math.cos(LAT / DEG));
    // in front of the ridge, behind it, on the other side, out of the terrain read (beyond 30 km)
    const track = await seenTrack(panorama, Float64Array.from([km(1), LAT, km(3), LAT, km(-3), LAT, km(40), LAT]));
    expect(Array.from(track.seen)).toEqual([1, 0, 1, 0]);
    expect(track.azimuths[0] * DEG).toBeCloseTo(90, 0);
    expect(track.azimuths[2] * DEG).toBeCloseTo(270, 0);
    expect(track.distances[0]).toBeCloseTo(1000, -1);
    // on the plain 1 km away, 1 m above it: 1 m under the eye
    expect(track.angles[0] * DEG).toBeCloseTo(Math.atan2(-1, 1000) * DEG, 1);
    expect(track.angles[3]).toBeNaN();
  });
});
