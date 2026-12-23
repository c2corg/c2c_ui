import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import avalancheBulletins from './avalanche-bulletin-service';
import { findAvalancheRegions } from './avalanche-regions';

const square = (x: number) => ({
  type: 'Polygon' as const,
  coordinates: [
    [
      [x, 0],
      [x + 1, 0],
      [x + 1, 1],
      [x, 1],
      [x, 0],
    ],
  ],
});
const feature = (id: string, geometry: unknown) => ({ type: 'Feature', properties: { id, name: id }, geometry });

describe('findAvalancheRegions', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => vi.restoreAllMocks());

  it('skips a region Turf cannot test, without hiding the others', async () => {
    vi.spyOn(avalancheBulletins, 'getRegionPolygons').mockResolvedValue({
      type: 'FeatureCollection',
      features: [
        feature('NULL', null),
        feature('EMPTY', { type: 'Polygon', coordinates: [[]] }),
        feature('FAR', square(10)),
        feature('NEAR', square(0)),
      ],
    } as never);

    const found = await findAvalancheRegions({ type: 'Point', coordinates: [0.5, 0.5] }, 'en');

    expect(found).toEqual([{ id: 'NEAR', name: 'NEAR' }]);
  });
});
