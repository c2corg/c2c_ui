import { afterEach, describe, expect, it, vi } from 'vitest';

import service, { isOtherSite, type PartnerOutingsAnswer, toDocument, trackDocument } from './partner-outings-service';

import { fromLonLat } from '@/js/geo/projection';
import { c2cOuting, geometry, partnerOuting, track } from '@/views/portals/metaskirando/fixtures';

const answer: PartnerOutingsAnswer = { total: 0, items: [], sources: [] };

describe('partner outings service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends arrays comma separated, with the language and the paging', async () => {
    const get = vi.spyOn(service.axios, 'get').mockResolvedValue({ data: answer });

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
    const get = vi.spyOn(service.axios, 'get').mockResolvedValue({ data: answer });

    await service.getAll({ a: [], act: [], sources: [], date: '', pl: 'en' });
    await service.getAll({});

    expect(get.mock.calls.map(([, config]) => config?.params)).toEqual([{ pl: 'en' }, {}]);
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
    const get = vi.spyOn(service.axios, 'get').mockResolvedValue({ data: answer });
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
    const get = vi.spyOn(service.axios, 'get').mockResolvedValue({ data: { sources: rows } });
    const { signal } = new AbortController();

    await expect(service.getSources(signal)).resolves.toEqual(rows);
    expect(get).toHaveBeenCalledWith('/partner-outings/sources', { signal });
  });

  it('rejects when the API fails', async () => {
    vi.spyOn(service.axios, 'get').mockRejectedValue(new Error('503'));

    await expect(service.getAll({})).rejects.toThrow('503');
  });
});

describe('partner outings as documents', () => {
  it('keeps what a map draws: the point and its precision, the title, the site and its page', () => {
    const document = toDocument(partnerOuting({ geometry: geometry('summit') }));
    expect(document).toEqual({
      type: 'o',
      id: 'gulliver:1',
      source: 'gulliver',
      url: 'https://gulliver.it/gita/1/',
      title: 'Monte Rosa',
      date_start: '2026-02-14',
      date_end: '2026-02-14',
      activities: ['skitouring'],
      geometry: { geom: geometry().geom, quality: 'summit' },
    });
    expect(isOtherSite(document)).toBe(true);
    // its title as the documents without locales have it
    expect(document.locales).toBeUndefined();
  });

  it('keeps the document_id of a c2c outing, which is not of another site', () => {
    const document = toDocument(c2cOuting());
    expect(document.document_id).toBe(77);
    expect(isOtherSite(document)).toBe(false);
    expect(isOtherSite({ type: 'o', document_id: 1 })).toBe(false);
    expect(toDocument(partnerOuting()).geometry).toBeNull();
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
