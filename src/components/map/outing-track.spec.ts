import { describe, expect, it } from 'vitest';

import { isWholeOutingTrack } from './outing-track';

import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// 10 points over about 7 km, 1000 m up when it has elevations
const track = (withElevations = true) =>
  JSON.stringify({
    type: 'LineString',
    coordinates: Array.from({ length: 11 }, (_, i) => [
      ...fromLonLat([6.8 + i * 0.009, 45.9]),
      ...(withElevations ? [1000 + i * 100] : []),
    ]),
  });
const outing = (figures: Record<string, unknown>, geomDetail: string | null = track(), type = 'o') =>
  ({ document_id: 1, type, geometry: { geom_detail: geomDetail }, ...figures }) as unknown as C2cDocument;

describe('isWholeOutingTrack', () => {
  it('compares the track with the distance and the elevation gain of the outing', () => {
    expect(isWholeOutingTrack(outing({ length_total: 7500, height_diff_up: 1200 }))).toBe(true);
    // one alone
    expect(isWholeOutingTrack(outing({ length_total: 7500 }))).toBe(true);
    expect(isWholeOutingTrack(outing({ height_diff_up: 1200 }))).toBe(true);
  });

  it('is not a part of the outing, by either figure', () => {
    expect(isWholeOutingTrack(outing({ length_total: 14000, height_diff_up: 1000 }))).toBe(false);
    expect(isWholeOutingTrack(outing({ length_total: 7000, height_diff_up: 2500 }))).toBe(false);
  });

  it('ignores the elevation gain when the track has no elevations', () => {
    expect(isWholeOutingTrack(outing({ length_total: 7500, height_diff_up: 1200 }, track(false)))).toBe(true);
    expect(isWholeOutingTrack(outing({ height_diff_up: 1200 }, track(false)))).toBe(false);
  });

  it('does not tell without figures, without a track, for a track of no length, nor for another document', () => {
    expect(isWholeOutingTrack(outing({}))).toBe(false);
    expect(isWholeOutingTrack(outing({ length_total: 7500 }, null))).toBe(false);
    const [x, y] = fromLonLat([6.8, 45.9]);
    const still = JSON.stringify({ type: 'LineString', coordinates: Array(2).fill([x, y]) });
    expect(isWholeOutingTrack(outing({ length_total: 7500 }, still))).toBe(false);
    expect(isWholeOutingTrack(outing({ length_total: 7500 }, track(), 'r'))).toBe(false);
  });
});
