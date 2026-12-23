import { afterEach, describe, expect, it, vi } from 'vitest';

import avalancheBulletins from './avalanche-bulletin-service';

import { HttpError } from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';

const failure = (status: number) => new HttpError('failed', 'ERR_BAD_REQUEST', {}, httpResponse({ data: '', status }));

const answer = (data: unknown) => vi.spyOn(avalancheBulletins.http, 'get').mockResolvedValue(httpResponse({ data }));

describe('avalanche bulletin service', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fetches the bulletins of a region, latest or of a day, in the language of the API', async () => {
    const get = answer({ bulletins: [{ id: 1 }] });
    const signal = new AbortController().signal;

    expect(await avalancheBulletins.getBulletins('FR-03', '2026-11-24', 'fr', signal)).toEqual([{ id: 1 }]);
    expect(get).toHaveBeenCalledWith('/avalanche/bulletins', {
      params: { region: 'FR-03', date: '2026-11-24', lang: 'fr' },
      signal,
    });

    await avalancheBulletins.getBulletins('FR-03', undefined, 'xx');
    expect(get).toHaveBeenLastCalledWith('/avalanche/bulletins', {
      params: { region: 'FR-03', date: 'latest' },
      signal: undefined,
    });
  });

  it('asks for the Chinese of the API (zh) when the UI is in zh_CN', async () => {
    const get = answer({ regions: [] });

    await avalancheBulletins.getRegions('zh_CN');
    expect(get).toHaveBeenLastCalledWith('/avalanche/regions', { params: { lang: 'zh' }, signal: undefined });

    await avalancheBulletins.getRegionPolygons('zh_CN');
    expect(get).toHaveBeenLastCalledWith('/avalanche/regions/polygons', {
      params: { simplified: 1, lang: 'zh' },
      signal: undefined,
    });
  });

  it('gives the latest danger of the regions, without a row that has none', async () => {
    const get = answer({
      days: [
        { region: 'FR-03', date: '2026-12-23', danger: { max: 3 } },
        { region: 'FR-04', date: '2026-12-23', danger: null },
      ],
    });

    expect((await avalancheBulletins.getLatestDays()).map((day) => day.region)).toEqual(['FR-03']);
    expect(get).toHaveBeenCalledWith('/avalanche/days', { params: { date: 'latest' }, signal: undefined });
  });

  it('asks for the snow of a period', async () => {
    const get = answer({ days: [{ region: 'FR-03', date: '2026-12-22', snow: null }] });

    expect(await avalancheBulletins.getSnowDays('2026-12-15', '2026-12-22')).toHaveLength(1);
    expect(get).toHaveBeenCalledWith('/avalanche/days', {
      params: { from: '2026-12-15', to: '2026-12-22', include: 'snow' },
      signal: undefined,
    });
  });

  it('fails on an error, a 404 included', async () => {
    vi.spyOn(avalancheBulletins.http, 'get').mockRejectedValue(failure(404));
    await expect(avalancheBulletins.getBulletins('XX-99')).rejects.toThrow('failed');
    await expect(avalancheBulletins.getRegionPolygons('fr')).rejects.toThrow('failed');
  });

  it('gives the PDF of a massif through the API', () => {
    expect(avalancheBulletins.pdfUrl('FR-03')).toMatch(/\/avalanche\/bulletins\/FR-03\/pdf$/);
  });
});
