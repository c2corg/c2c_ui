import { beforeEach, describe, expect, it, vi } from 'vitest';

const getReachable = vi.fn();
const getCheck = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getReachable: (...args: unknown[]) => getReachable(...args),
  getCheck: (...args: unknown[]) => getCheck(...args),
}));

const { ensureItinevertSearch, resetItinevertSearch, useItinevertSearch } = await import('./itinevert-search');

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

  it('shows the journey of the route checked last on the map, and on demand', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    const { routeAccess, checkRoute, shownCheck, shownRoute, showJourneyOnMap, mapRequest } = useItinevertSearch();
    expect(shownCheck.value).toBeNull();
    await checkRoute(routeAccess(10)!);
    expect(shownRoute.value).toBe(10);
    expect(shownCheck.value).toEqual({ arrival: 540 });
    const request = mapRequest.value;
    showJourneyOnMap(10);
    expect(mapRequest.value).toBe(request + 1);
    // a route not checked: nothing to show
    showJourneyOnMap(11);
    expect(mapRequest.value).toBe(request + 1);
    // another search: no journey shown
    await ensureItinevertSearch({});
    expect(shownCheck.value).toBeNull();
  });

  it('searches and checks a one-way trip: the outbound alone', async () => {
    getReachable.mockResolvedValue({ data: answer });
    const found = await ensureItinevertSearch({ itv: `${ITV},oneway`, itvp: '5.715,45.191' });
    expect(getReachable).toHaveBeenCalledWith({ origin: 'stop_area:1', date: '2026-12-05', oneWay: true });
    const { search, routeAccess, checkRoute } = useItinevertSearch();
    expect(search.value?.one_way).toBe(true);
    expect(found).toBe(answer);
    await checkRoute(routeAccess(10)!);
    expect(getCheck).toHaveBeenCalledWith('2026-12-05', { lon: 5.715, lat: 45.191 }, 2, null);
    // the search of both ways is another one
    await ensureItinevertSearch({ itv: ITV });
    expect(getReachable).toHaveBeenCalledTimes(2);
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

  const deferred = <T>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
  const other = { ...answer, origin: 'stop_area:2', origin_name: 'Voiron' };
  const OTHER = 'stop_area:2,2026-12-05';

  it('ignores the answer of a search asked before the last one', async () => {
    const first = deferred<{ data: typeof answer }>();
    getReachable.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ data: other });
    const slow = ensureItinevertSearch({ itv: ITV });
    await ensureItinevertSearch({ itv: OTHER });
    first.resolve({ data: answer });
    await slow;
    expect(useItinevertSearch().search.value?.origin).toBe('stop_area:2');
  });

  it('does not restore a search removed while it was computed', async () => {
    const first = deferred<{ data: typeof answer }>();
    getReachable.mockReturnValueOnce(first.promise);
    const slow = ensureItinevertSearch({ itv: ITV });
    await ensureItinevertSearch({});
    first.resolve({ data: answer });
    await slow;
    expect(useItinevertSearch().search.value).toBeNull();
  });

  it('forgets the search when it is reset', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV });
    resetItinevertSearch();
    expect(useItinevertSearch().routeAccess(10)).toBeUndefined();
  });

  it('keeps the address of the search shown when the next one fails', async () => {
    getReachable.mockResolvedValueOnce({ data: answer }).mockRejectedValueOnce(new Error('busy'));
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    await expect(ensureItinevertSearch({ itv: OTHER, itvp: '6.000,45.000' })).rejects.toThrow('busy');
    const { routeAccess, checkRoute } = useItinevertSearch();
    await checkRoute(routeAccess(10)!);
    expect(getCheck).toHaveBeenCalledWith('2026-12-05', { lon: 5.715, lat: 45.191 }, 2, 2);
  });

  it('changes the address of the same search without computing it again', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    await ensureItinevertSearch({ itv: ITV, itvp: '6.000,45.000' });
    const { routeAccess, checkRoute } = useItinevertSearch();
    await checkRoute(routeAccess(10)!);
    expect(getReachable).toHaveBeenCalledTimes(1);
    expect(getCheck).toHaveBeenCalledWith('2026-12-05', { lon: 6, lat: 45 }, 2, 2);
  });

  it('ignores the check answered after the address changed', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    const late = deferred<{ data: { arrival: number } }>();
    getCheck.mockReturnValueOnce(late.promise);
    const { routeAccess, checkRoute, routeCheck } = useItinevertSearch();
    const checking = checkRoute(routeAccess(10)!);
    await ensureItinevertSearch({ itv: ITV, itvp: '6.000,45.000' });
    late.resolve({ data: { arrival: 111 } });
    await checking;
    expect(routeCheck(10)).toBeUndefined();
  });

  it('ignores the failure of a check made before the address changed', async () => {
    getReachable.mockResolvedValue({ data: answer });
    await ensureItinevertSearch({ itv: ITV, itvp: '5.715,45.191' });
    const late = deferred<{ data: { arrival: number } }>();
    getCheck.mockReturnValueOnce(late.promise);
    const { routeAccess, checkRoute, routeCheck } = useItinevertSearch();
    const checking = checkRoute(routeAccess(10)!);
    await ensureItinevertSearch({ itv: ITV, itvp: '6.000,45.000' });
    await checkRoute(routeAccess(10)!);
    late.reject(new Error('down'));
    await checking;
    expect(routeCheck(10)?.answer).toEqual({ arrival: 540 });
  });

  it('computes the search again after a failure', async () => {
    getReachable.mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ data: answer });
    await expect(ensureItinevertSearch({ itv: ITV })).rejects.toThrow('busy');
    expect(await ensureItinevertSearch({ itv: ITV })).toEqual(answer);
  });
});
