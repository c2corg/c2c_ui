import { beforeEach, describe, expect, it, vi } from 'vitest';

const getReachable = vi.fn();
const getCheck = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getReachable: (...args: unknown[]) => getReachable(...args),
  getCheck: (...args: unknown[]) => getCheck(...args),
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
    getCheck.mockReset();
    getCheck.mockResolvedValue({ data: { arrival: 540 } });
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

  it('checks a route from the address of the url', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    const { routeAccess, checkRoute, routeCheck } = useItinevertSearch();
    await checkRoute(routeAccess(10)!);
    expect(getCheck).toHaveBeenCalledWith('2026-12-05', { lon: 5.715, lat: 45.191 }, 2, 2);
    expect(routeCheck(10)?.answer).toEqual({ arrival: 540 });
    // kept in memory: no second call for the same route
    await checkRoute(routeAccess(10)!);
    expect(getCheck).toHaveBeenCalledTimes(1);
  });

  it('checks from the position of the hub without address in the url (old link)', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV });
    const { routeAccess, checkRoute } = useItinevertSearch();
    await checkRoute(routeAccess(10)!);
    expect(getCheck).toHaveBeenCalledWith('2026-12-05', { lon: 5.7146, lat: 45.1914 }, 2, 2);
  });

  it('forgets the checks when the search or the address changes', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    const { routeAccess, checkRoute, routeCheck } = useItinevertSearch();
    await checkRoute(routeAccess(10)!);
    expect(routeCheck(10)).toBeDefined();
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    expect(routeCheck(10)).toBeDefined();
    await ensureItinevertSearch({ itv: ITV, itvp: '6.000,45.000' });
    expect(routeCheck(10)).toBeUndefined();
    await checkRoute(routeAccess(10)!);
    expect(getCheck).toHaveBeenLastCalledWith('2026-12-05', { lon: 6, lat: 45 }, 2, 2);
    await ensureItinevertSearch({ other: 'value' });
    expect(routeCheck(10)).toBeUndefined();
  });

  it('computes the search again after a failure', async () => {
    getReachable.mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ data: answer });
    await expect(ensureItinevertSearch({ itv: ITV })).rejects.toThrow('busy');
    expect(await ensureItinevertSearch({ itv: ITV })).toEqual(answer);
  });
});
