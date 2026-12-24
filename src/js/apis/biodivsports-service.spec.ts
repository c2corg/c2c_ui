// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import biodivSportsService from './biodivsports-service';

import { httpResponse } from '@/js/apis/http-test-utils';

const page = (ids: number[], next: string | null, count = 3) =>
  Promise.resolve(httpResponse({ data: { count, results: ids.map((id) => ({ id })), next } }));

const NEXT = 'https://biodiv-sports.fr/api/v2/sensitivearea/?page=2&page_size=100';

describe('biodivSportsService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads the areas of every page, not only the first one', async () => {
    const get = vi
      .spyOn(biodivSportsService.http, 'get')
      .mockReturnValueOnce(page([1, 2], NEXT))
      .mockReturnValueOnce(page([3], null));

    const response = await biodivSportsService.fetchData([6, 45, 7, 46], ['hiking'], 'fr');

    expect(response.data.results).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0]).toEqual([
      '/sensitivearea/',
      {
        params: expect.objectContaining({
          in_bbox: '6,45,7,46',
          language: 'fr',
          practices: '1,2,4',
          page_size: '100',
          // every area of the year, not only those sensitive this month
          period: 'ignore',
        }),
      },
    ]);
    // the next page is asked by the URL the answer gives
    expect(get.mock.calls[1]).toEqual([NEXT]);
  });

  it('sends one request when the areas fit in one page', async () => {
    const get = vi.spyOn(biodivSportsService.http, 'get').mockReturnValueOnce(page([1], null));

    const response = await biodivSportsService.fetchData([6, 45, 7, 46], undefined, 'de');

    expect(response.data.results).toEqual([{ id: 1 }]);
    expect(get).toHaveBeenCalledTimes(1);
    // no activities: every practice; German: English
    expect(get.mock.calls[0][1]?.params).not.toHaveProperty('practices');
    expect(get.mock.calls[0][1]?.params).toHaveProperty('language', 'en');
  });

  it('asks the following pages at once, up to 10 pages', async () => {
    let release = () => {};
    const blocked = new Promise<void>((resolve) => (release = resolve));
    const get = vi
      .spyOn(biodivSportsService.http, 'get')
      .mockReturnValueOnce(page([1], NEXT, 5000))
      .mockImplementation(() => blocked.then(() => page([2], NEXT, 5000)));

    const response = biodivSportsService.fetchData([6, 45, 7, 46], undefined, 'fr');
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(10));
    // all asked before any answer
    release();

    expect((await response).data.results).toHaveLength(10);
    expect(get.mock.calls.slice(1).map(([url]) => new URL(url).searchParams.get('page'))).toEqual([
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ]);
  });

  it('fails when a later page fails, for the map to load the view again', async () => {
    vi.spyOn(biodivSportsService.http, 'get')
      .mockReturnValueOnce(page([1], NEXT))
      .mockReturnValueOnce(Promise.reject(new Error('network')));

    await expect(biodivSportsService.fetchData([6, 45, 7, 46], undefined, 'fr')).rejects.toThrow('network');
  });
});
