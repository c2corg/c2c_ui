import { afterEach, describe, expect, it, vi } from 'vitest';

import avalancheBulletins from './avalanche-bulletin-service';

import { HttpError } from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';

const failure = (status: number) => new HttpError('failed', 'ERR_BAD_REQUEST', {}, httpResponse({ data: '', status }));

describe('avalanche bulletin service', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fetches the bulletins of a region for a day, in the language of the API', async () => {
    const get = vi
      .spyOn(avalancheBulletins.http, 'get')
      .mockResolvedValue(httpResponse({ data: { bulletins: [{ id: 1 }] } }));
    const signal = new AbortController().signal;

    expect(await avalancheBulletins.getBulletinsOfDay('FR-03', '2026-11-24', 'fr', signal)).toEqual([{ id: 1 }]);
    expect(get).toHaveBeenCalledWith('/avalanche-bulletins/regions/FR-03/2026-11-24', {
      params: { lang: 'fr' },
      signal,
    });

    await avalancheBulletins.getBulletinsOfDay('FR-03', '2026-11-24', 'xx');
    expect(get).toHaveBeenLastCalledWith('/avalanche-bulletins/regions/FR-03/2026-11-24', {
      params: {},
      signal: undefined,
    });
  });

  it('asks for the Chinese of the API (zh) when the UI is in zh_CN', async () => {
    const get = vi.spyOn(avalancheBulletins.http, 'get').mockResolvedValue(httpResponse({ data: { bulletins: [] } }));

    await avalancheBulletins.getLatestBulletins('FR-03', 'zh_CN');
    expect(get).toHaveBeenLastCalledWith('/avalanche-bulletins/regions/FR-03/latest', {
      params: { lang: 'zh' },
      signal: undefined,
    });
    await avalancheBulletins.getRegions('zh_CN');
    expect(get).toHaveBeenLastCalledWith('/avalanche-regions', {
      params: { simplified: 1, lang: 'zh' },
      signal: undefined,
    });
  });

  it('gives no bulletin when none is stored for the day (404), fails on other errors', async () => {
    const get = vi.spyOn(avalancheBulletins.http, 'get').mockRejectedValue(failure(404));
    expect(await avalancheBulletins.getBulletinsOfDay('FR-03', '2020-01-01')).toEqual([]);

    get.mockRejectedValue(failure(500));
    await expect(avalancheBulletins.getBulletinsOfDay('FR-03', '2020-01-01')).rejects.toThrow('failed');
  });

  it('gives no regions when the endpoint is not deployed (404), fails on other errors', async () => {
    const get = vi.spyOn(avalancheBulletins.http, 'get').mockRejectedValue(failure(404));
    expect(await avalancheBulletins.getRegions('fr')).toEqual({ type: 'FeatureCollection', features: [] });
    expect(get).toHaveBeenCalledWith('/avalanche-regions', {
      params: { simplified: 1, lang: 'fr' },
      signal: undefined,
    });

    get.mockRejectedValue(failure(503));
    await expect(avalancheBulletins.getRegions('fr')).rejects.toThrow('failed');
  });
});
