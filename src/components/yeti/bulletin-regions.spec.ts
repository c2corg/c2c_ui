import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { findBulletinRegions } from './bulletin-regions';

import avalancheBulletins, { type AvalancheDangerDay } from '@/js/apis/avalanche-bulletin-service';

const findAvalancheRegions = vi.fn();
vi.mock('@/js/apis/avalanche-regions', () => ({
  findAvalancheRegions: (...args: unknown[]) => findAvalancheRegions(...args),
}));

// points in EPSG:3857: Chamonix (Mont-Blanc), Grenoble area (Belledonne), the middle of nowhere
const chamonix = { geom: JSON.stringify({ type: 'Point', coordinates: [765000, 5767000] }) };
const belledonne = { geom: JSON.stringify({ type: 'Point', coordinates: [673000, 5670000] }) };
const nowhere = { geom: JSON.stringify({ type: 'Point', coordinates: [0, 0] }) };

const rating = (region: string, validEnd: string | null = null): AvalancheDangerDay => ({
  region,
  date: '2026-01-01',
  danger: { max: 3, validEnd } as AvalancheDangerDay['danger'],
});

describe('findBulletinRegions', () => {
  beforeEach(() => {
    findAvalancheRegions.mockResolvedValue([]);
    vi.spyOn(avalancheBulletins, 'getLatestDays').mockResolvedValue([rating('FR-03'), rating('FR-08')]);
  });
  afterEach(() => vi.restoreAllMocks());

  it('maps a geometry to the EAWS regions it crosses, with their rating', async () => {
    findAvalancheRegions.mockResolvedValueOnce([{ id: 'FR-03', name: 'Mont-Blanc' }]);
    const regions = await findBulletinRegions([chamonix]);
    // with the name the API gives the region
    expect(regions).toEqual([{ regionId: 'FR-03', name: 'Mont-Blanc', rating: rating('FR-03'), failed: false }]);
  });

  it('gives the union of the regions of several geometries, without duplicates', async () => {
    findAvalancheRegions
      .mockResolvedValueOnce([{ id: 'FR-03' }])
      .mockResolvedValueOnce([{ id: 'FR-03' }, { id: 'FR-08' }]);
    const regions = await findBulletinRegions([chamonix, belledonne, null]);
    expect(regions.map((region) => region.regionId).sort()).toEqual(['FR-03', 'FR-08']);
  });

  it('gives none without geometry, nor region', async () => {
    expect(await findBulletinRegions([])).toEqual([]);
    expect(await findBulletinRegions([null, {}])).toEqual([]);
    expect(findAvalancheRegions).not.toHaveBeenCalled();

    findAvalancheRegions.mockResolvedValueOnce([]);
    expect(await findBulletinRegions([nowhere])).toEqual([]);
    expect(avalancheBulletins.getLatestDays).not.toHaveBeenCalled();
  });

  it('leaves out a danger that is over', async () => {
    findAvalancheRegions.mockResolvedValueOnce([{ id: 'FR-03' }]);
    vi.spyOn(avalancheBulletins, 'getLatestDays').mockResolvedValue([rating('FR-03', '2020-01-01T17:00:00Z')]);
    const regions = await findBulletinRegions([chamonix]);
    expect(regions[0].rating).toBeNull();
  });

  it('gives a null rating for a region with no current one', async () => {
    findAvalancheRegions.mockResolvedValueOnce([{ id: 'FR-03' }]);
    vi.spyOn(avalancheBulletins, 'getLatestDays').mockResolvedValue([]);
    const regions = await findBulletinRegions([chamonix]);
    expect(regions).toEqual([{ regionId: 'FR-03', name: undefined, rating: null, failed: false }]);
  });
});
