// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { fetchPeaks, peakOf } from './panorama-peaks';

const { getMapPeaks } = vi.hoisted(() => ({ getMapPeaks: vi.fn() }));
vi.mock('@/js/apis/c2c', () => ({ default: { getMapPeaks } }));

const waypoint = (id: number, title: string | null = 'Pointe') => ({
  document_id: id,
  waypoint_type: 'summit',
  elevation: 3000,
  locales: [{ title }],
  geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [707_000, 5_615_000] }) },
});

describe('panorama peaks', () => {
  it('reads a waypoint of the API', () => {
    const peak = peakOf(waypoint(1))!;
    expect(peak).toMatchObject({ id: 1, title: 'Pointe', type: 'summit', elevation: 3000 });
    expect(peak.lon).toBeCloseTo(6.351, 3);
    expect(peak.lat).toBeCloseTo(44.9586, 3);
    expect(peakOf(waypoint(2, null))).toBeNull();
    expect(peakOf({ document_id: 3, locales: [{ title: 'x' }], geometry: null })).toBeNull();
  });

  it('asks the summits and passes of the box to the API made for it', async () => {
    getMapPeaks.mockResolvedValueOnce({
      data: {
        peaks: [
          [1, 'summit', 3613, 6.389, 44.956, 'Pic de Neige Cordier'],
          [2, 'pass', null, 6.38, 44.95, 'Brèche'],
          [3, 'summit', 3000, 6.37, 44.94, null],
        ],
        truncated: false,
      },
    });
    const peaks = await fetchPeaks(6.35, 44.98, 'fr');
    expect(peaks).toEqual([
      { id: 1, type: 'summit', elevation: 3613, lon: 6.389, lat: 44.956, title: 'Pic de Neige Cordier' },
      { id: 2, type: 'pass', elevation: null, lon: 6.38, lat: 44.95, title: 'Brèche' },
    ]);
    expect(getMapPeaks.mock.calls[0][0]).toMatchObject({ pl: 'fr' });
    const [west, south, east, north] = (getMapPeaks.mock.calls[0][0].bbox as string).split(',').map(Number);
    // 30 km around: 60 km across, more in the projection at this latitude
    expect((east - west) / 1000).toBeCloseTo(60 / Math.cos((44.98 * Math.PI) / 180), -1);
    expect(north).toBeGreaterThan(south);
  });

  it('fails when the API fails', async () => {
    getMapPeaks.mockRejectedValueOnce(new Error('Network Error'));
    await expect(fetchPeaks(6.35, 44.98, 'fr')).rejects.toThrow('Network Error');
  });
});
