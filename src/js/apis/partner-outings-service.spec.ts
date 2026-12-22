import { afterEach, describe, expect, it, vi } from 'vitest';

import { httpResponse } from './http-test-utils';
import service, { asDocument, isOtherSite, type PartnerOutingsAnswer, trackDocument } from './partner-outings-service';

import { fromLonLat } from '@/js/geo/projection';
import { c2cOuting, geometry, partnerOuting, track } from '@/views/portals/metaskirando/fixtures';

const answer: PartnerOutingsAnswer = { total: 0, items: [], sources: [] };

describe('partner outings service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends arrays comma separated, with the language and the paging', async () => {
    const get = vi.spyOn(service.http, 'get').mockResolvedValue(httpResponse({ data: answer }));

    await service.getAll({
      a: [14295, 14296],
      act: ['skitouring'],
      date: '2026-11-01,2026-11-20',
      sources: ['skitour', 'c2c'],
      limit: 50,
      offset: 100,
      pl: 'fr',
    });

    expect(get).toHaveBeenCalledWith('/partner-outings', {
      params: {
        a: '14295,14296',
        act: 'skitouring',
        date: '2026-11-01,2026-11-20',
        sources: 'skitour,c2c',
        limit: 50,
        offset: 100,
        pl: 'fr',
      },
      signal: undefined,
    });
  });

  it('leaves out the empty filters', async () => {
    const get = vi.spyOn(service.http, 'get').mockResolvedValue(httpResponse({ data: answer }));

    await service.getAll({ a: [], act: [], sources: [], date: '', pl: 'en' });
    await service.getAll({});

    expect(get.mock.calls.map(([, config]) => config?.params)).toEqual([{ pl: 'en' }, {}]);
  });

  it('asks the outings of a waypoint, and the partner routes of a waypoint or a route', async () => {
    const get = vi.spyOn(service.http, 'get').mockResolvedValue(httpResponse({ data: { total: 0, items: [] } }));

    expect(service.params({ w: 37371, sources: ['skitour'] })).toEqual({ w: 37371, sources: 'skitour' });
    await service.getRoutes({ w: 37371, date: '2025-12-12,2026-12-11', pl: 'fr', limit: 100 });
    await service.getRoutes({ r: 46393 });

    expect(get.mock.calls.map(([url, config]) => [url, config?.params])).toEqual([
      ['/partner-routes', { w: 37371, date: '2025-12-12,2026-12-11', pl: 'fr', limit: 100 }],
      ['/partner-routes', { r: 46393 }],
    ]);
  });

  it('asks the outings of a massif', () => {
    expect(service.params({ region: 'FR-14' })).toEqual({ region: 'FR-14' });
    expect(service.params({ region: '' })).toEqual({});
  });

  it('keeps a zero offset', () => {
    expect(service.params({ offset: 0 })).toEqual({ offset: 0 });
  });

  it('joins the extent, and leaves out one that is not four numbers', () => {
    expect(service.params({ bbox: [1, 2, 3, 4] })).toEqual({ bbox: '1,2,3,4' });
    expect(service.params({ bbox: [] })).toEqual({});
    expect(service.params({ steep: true, sources: ['c2c', 'skitour'] })).toEqual({
      steep: 'true',
      sources: 'c2c,skitour',
    });
    expect(service.params({ steep: false })).toEqual({ steep: 'false' });
    expect(service.params({ steep: undefined, sources: [] })).toEqual({});
  });

  it('passes the abort signal and returns the answer', async () => {
    const get = vi.spyOn(service.http, 'get').mockResolvedValue(httpResponse({ data: answer }));
    const { signal } = new AbortController();

    await expect(service.getAll({}, signal)).resolves.toBe(answer);
    expect(get.mock.calls[0][1]?.signal).toBe(signal);
  });

  it('reads the health of the sources', async () => {
    const rows = [
      {
        source: 'skitour',
        status: 'degraded',
        last_success_at: null,
        site_name: 'skitour.fr',
        last_skipped: { too_old: 1 },
      },
    ];
    const get = vi.spyOn(service.http, 'get').mockResolvedValue(httpResponse({ data: { sources: rows } }));
    const { signal } = new AbortController();

    await expect(service.getSources(signal)).resolves.toEqual(rows);
    expect(get).toHaveBeenCalledWith('/partner-outings/sources', { signal });
  });

  it('rejects when the API fails', async () => {
    vi.spyOn(service.http, 'get').mockRejectedValue(new Error('503'));

    await expect(service.getAll({})).rejects.toThrow('503');
  });
});

describe('partner outings as documents', () => {
  it('are documents as the API gives them: an outing, with its point and site', () => {
    const outing = partnerOuting({ geometry: geometry('summit') });
    const document = asDocument(outing);
    // the same object: the adapter only types it
    expect(document).toBe(outing);
    expect(document).toMatchObject({ type: 'o', id: 'gulliver:1', source: 'gulliver', title: 'Monte Rosa' });
    expect(document.document_id).toBeUndefined();
    expect(isOtherSite(document)).toBe(true);
  });

  it('keeps a c2c outing of the answer a c2c document', () => {
    const document = asDocument(c2cOuting());
    expect(document.document_id).toBe(77);
    expect(isOtherSite(document)).toBe(false);
    expect(isOtherSite({ type: 'o', document_id: 1 })).toBe(false);
  });

  it('gives the track as the line of the same outing, in EPSG:3857', () => {
    const document = trackDocument(partnerOuting({ geometry: geometry() }), track());
    expect(document.id).toBe('gulliver:1');
    expect(document.geometry!.geom).toBeUndefined();
    const line = JSON.parse(document.geometry!.geom_detail!);
    expect(line.type).toBe('LineString');
    expect(line.coordinates[0][0]).toBeCloseTo(fromLonLat([7.86, 45.92])[0], 3);
    expect(line.coordinates[0][1]).toBeCloseTo(fromLonLat([7.86, 45.92])[1], 3);

    const multi = trackDocument(
      partnerOuting(),
      track(
        {},
        {
          type: 'MultiLineString',
          coordinates: [
            [
              [7.86, 45.92],
              [7.87, 45.93],
            ],
          ],
        }
      )
    );
    expect(JSON.parse(multi.geometry!.geom_detail!).type).toBe('MultiLineString');
  });
});
