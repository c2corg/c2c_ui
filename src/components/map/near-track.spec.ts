// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { fetchAlong, nearTrack } from './near-track';

import { fromLonLat } from '@/js/geo/projection';

const line = (...positions: number[][]) => ({
  type: 'LineString',
  coordinates: positions.map((position) => fromLonLat(position)),
});
// 0.01° of latitude is 1.11 km, 0.001° of longitude 78 m at 45° N
const northwards = line([6, 45], [6, 45.02]);
const track = nearTrack(northwards)!;

describe('nearTrack', () => {
  it('has no index without a line', () => {
    expect(nearTrack(null)).toBeNull();
    expect(nearTrack({ type: 'Point', coordinates: [0, 0] })).toBeNull();
    expect(nearTrack({ type: 'LineString', coordinates: [[0, 0]] })).toBeNull();
  });

  it('tells how far a place is from the track, and how far along it', () => {
    const near = track.nearest(fromLonLat([6.002, 45.01]), 250)!;
    expect(near.distance).toBeGreaterThan(150);
    expect(near.distance).toBeLessThan(165);
    expect(near.along).toBeGreaterThan(1080);
    expect(near.along).toBeLessThan(1140);
    expect(track.nearest(fromLonLat([6.002, 45.01]), 100)).toBeNull();
    // the end of the track counts
    expect(track.nearest(fromLonLat([6, 45.02]), 5)?.distance).toBeCloseTo(0);
  });

  it('tells how far along a track made of many short lines, as the pauses of a recording make', () => {
    const lines = Array.from({ length: 200 }, (_, i) => [
      fromLonLat([6, 45 + i * 0.0001]),
      fromLonLat([6, 45 + (i + 1) * 0.0001]),
    ]);
    const cut = nearTrack({ type: 'MultiLineString', coordinates: lines })!;
    expect(cut.nearest(fromLonLat([6, 45.02]), 5)!.along).toBeCloseTo(
      track.nearest(fromLonLat([6, 45.02]), 5)!.along,
      0
    );
  });

  it('follows the lines that go along the track, not those that cross it', () => {
    // 20 m to the side, on half of the track
    const beside = line([6.00025, 45], [6.00025, 45.01], [6.05, 45.01]);
    expect(track.shared(beside)).toBeGreaterThan(1050);
    expect(track.shared(beside)).toBeLessThan(1250);
    expect(track.follows(beside)).toBe(true);

    const across = line([5.97, 45.01], [6.03, 45.01]);
    expect(track.shared(across)).toBeLessThan(150);
    expect(track.follows(across)).toBe(false);
    // a short route that is on the track
    expect(track.follows(line([6, 45.001], [6, 45.004]))).toBe(true);
    expect(track.follows(line([6.1, 45], [6.1, 45.02]))).toBe(false);
  });

  it('counts once a way there and back, of the track or of the line', () => {
    // 670 m of the track
    const oneWay = line([6, 45.001], [6, 45.007], [6.05, 45.007]);
    const back = nearTrack(line([6, 45], [6, 45.02], [6, 45]))!;
    expect(back.shared(oneWay)).toBeLessThan(800);
    expect(back.follows(oneWay)).toBe(false);

    // laps of the same 330 m, all on the track
    const laps = line([6, 45.001], [6, 45.004], [6, 45.001], [6, 45.004], [6, 45.001], [6, 45.004]);
    expect(track.shared(laps)).toBeLessThan(500);
    expect(track.follows(laps)).toBe(true);
  });

  it('keeps the parts of a line that are near the track', () => {
    // it leaves the track, and comes back to it
    const parts = track.nearParts(line([6, 45], [6, 45.005], [6.05, 45.0075], [6, 45.01], [6, 45.02]));
    expect(parts.type).toBe('MultiLineString');
    expect(parts.coordinates).toHaveLength(2);
    expect(track.nearParts(line([6.1, 45], [6.1, 45.02])).coordinates).toEqual([]);
  });
});

describe('fetchAlong', () => {
  it('asks the box of the track once when the answer is whole', async () => {
    const fetchBox = vi.fn(async () => ({ items: [1, 2], truncated: false }));
    expect(await fetchAlong(track, 50, fetchBox, (item) => item)).toEqual({ items: [1, 2], truncated: false });
    expect(fetchBox).toHaveBeenCalledTimes(1);
    expect(fetchBox).toHaveBeenCalledWith(track.boxes(1, 50)[0].join(','), false);
  });

  it('cuts the track in pieces when its box has too much, each item once', async () => {
    const whole = track.boxes(1, 50)[0].join(',');
    const fetchBox = vi.fn(async (bbox: string) =>
      bbox === whole ? { items: [], truncated: true } : { items: ['shared', bbox], truncated: false }
    );
    const { items, truncated } = await fetchAlong(track, 50, fetchBox, (item) => item);
    expect(truncated).toBe(false);
    expect(items).toHaveLength(5);
    expect(items[0]).toBe('shared');
  });

  it('keeps what it gets from the smallest pieces, and says that some is missing', async () => {
    const fetchBox = vi.fn(async (_bbox: string, last: boolean) => ({ items: last ? ['a'] : [], truncated: true }));
    expect(await fetchAlong(track, 50, fetchBox, (item) => item)).toEqual({ items: ['a'], truncated: true });
    // it does not go on with a cut that is already too coarse
    expect(fetchBox).toHaveBeenCalledTimes(1 + 1 + 12);
  });
});
