// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import airspacesService, { MAX_PARTS, splitExtent } from './airspaces-service';

import { httpResponse } from '@/js/apis/http-test-utils';

const feature = (id: string) => ({
  type: 'Feature',
  id,
  geometry: { type: 'MultiPolygon', coordinates: [] },
  properties: { openaip_id: id, name: id, type: 4 },
});
const answer = (...ids: string[]) => Promise.resolve(httpResponse({ data: { features: ids.map(feature) } }));

describe('splitExtent', () => {
  it('keeps a box of 3 degrees or less whole', () => {
    expect(splitExtent([6, 45, 7, 46])).toEqual([[6, 45, 7, 46]]);
    expect(splitExtent([6, 45, 9, 48])).toEqual([[6, 45, 9, 48]]);
  });

  it('cuts a wider or higher box in equal parts of 3 degrees at most', () => {
    expect(splitExtent([5, 45, 9, 46])).toEqual([
      [5, 45, 7, 46],
      [7, 45, 9, 46],
    ]);
    const parts = splitExtent([0, 40, 7, 47]);
    expect(parts).toHaveLength(9);
    for (const [west, south, east, north] of parts) {
      expect(east - west).toBeLessThanOrEqual(3);
      expect(north - south).toBeLessThanOrEqual(3);
    }
  });

  it('asks nothing for a box of more than MAX_PARTS parts: a document across a continent', () => {
    expect(MAX_PARTS).toBe(9);
    expect(splitExtent([0, 40, 10, 47])).toEqual([]);
  });

  it('keeps a point as a box', () => {
    expect(splitExtent([6.5, 45.5, 6.5, 45.5])).toEqual([[6.5, 45.5, 6.5, 45.5]]);
  });
});

describe('airspacesService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks the airspaces of the box', async () => {
    const get = vi.spyOn(airspacesService.http, 'get').mockReturnValueOnce(answer('ctr-annecy'));

    const airspaces = await airspacesService.fetchAirspaces([6, 45, 7, 46]);

    expect(airspaces.map(({ id }) => id)).toEqual(['ctr-annecy']);
    expect(get.mock.calls).toEqual([['/airspaces', { params: { bbox: '6,45,7,46' } }]]);
  });

  it('asks a wide box in parts, and keeps each airspace once', async () => {
    const get = vi
      .spyOn(airspacesService.http, 'get')
      .mockReturnValueOnce(answer('ctr-annecy', 'tma-geneve'))
      .mockReturnValueOnce(answer('tma-geneve', 'ctr-chambery'));

    const airspaces = await airspacesService.fetchAirspaces([5, 45, 9, 46]);

    expect(get).toHaveBeenCalledTimes(2);
    expect(airspaces.map(({ id }) => id)).toEqual(['ctr-annecy', 'tma-geneve', 'ctr-chambery']);
  });

  it('fails when a part fails', async () => {
    vi.spyOn(airspacesService.http, 'get').mockReturnValueOnce(Promise.reject(new Error('network')));

    await expect(airspacesService.fetchAirspaces([6, 45, 7, 46])).rejects.toThrow('network');
  });
});
