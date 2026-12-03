import { beforeEach, describe, expect, it, vi } from 'vitest';

const getReachable = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getReachable: (...args: unknown[]) => getReachable(...args),
}));

const { ensureItinevertSearch, useItinevertSearch } = await import('./itinevert-search');

const ITV = 'stop_area:1,2026-12-05';
const answer = {
  origin: 'stop_area:1',
  origin_name: 'Grenoble',
  origin_lon: 5.7146,
  origin_lat: 45.1914,
  origin_insee: '38185',
  date: '2026-12-05',
  day_class: '2026:winter:saturday',
  computed_on: '2026-12-05',
  waypoints: [],
  routes: [
    {
      id: 10,
      arrival: 500,
      departure: 1000,
      arrival_waypoint_id: 2,
      departure_waypoint_id: 2,
      time_on_site: 500,
      duration: 300,
    },
  ],
};

describe('the itinevert search of the url', () => {
  beforeEach(async () => {
    getReachable.mockReset();
    await ensureItinevertSearch({});
  });

  it('computes the search once, the concurrent calls sharing it', async () => {
    getReachable.mockResolvedValue({ data: answer });
    const [first, second] = await Promise.all([
      ensureItinevertSearch({ itv: ITV }),
      ensureItinevertSearch({ itv: ITV }),
    ]);
    expect(first).toEqual(answer);
    expect(second).toEqual(answer);
    await ensureItinevertSearch({ itv: ITV });
    expect(getReachable).toHaveBeenCalledTimes(1);
    expect(getReachable).toHaveBeenCalledWith({ origin: 'stop_area:1', date: '2026-12-05' });
  });

  it('gives the access of the routes of the search', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV });
    const { search, routeAccess } = useItinevertSearch();
    expect(search.value?.origin).toBe('stop_area:1');
    expect(routeAccess(10)?.time_on_site).toBe(500);
    expect(routeAccess(11)).toBeUndefined();
    expect(routeAccess(undefined)).toBeUndefined();
  });

  it('forgets the search when the url has none', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV });
    expect(await ensureItinevertSearch({ other: 'value' })).toBeNull();
    expect(useItinevertSearch().routeAccess(10)).toBeUndefined();
  });

  it('computes the search again after a failure', async () => {
    getReachable.mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ data: answer });
    await expect(ensureItinevertSearch({ itv: ITV })).rejects.toThrow('busy');
    expect(await ensureItinevertSearch({ itv: ITV })).toEqual(answer);
  });
});
