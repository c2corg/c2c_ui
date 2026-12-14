import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { emptyFilters, MAX_PAGES, PAGE_SIZE, usePartnerOutingsStore, weekRange } from './partner-outings';

import { HttpError } from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';
import service, { type PartnerOuting, type PartnerOutingsAnswer } from '@/js/apis/partner-outings-service';
import { fromLonLat } from '@/js/geo/projection';
import { track } from '@/views/portals/metaskirando/fixtures';

vi.mock('@/js/apis/partner-outings-service', () => ({ default: { getAll: vi.fn(), getTrack: vi.fn() } }));

const getAll = vi.mocked(service.getAll);
const getTrack = vi.mocked(service.getTrack);

const outing = (id: string, date: string) => ({ id, date, source: id.split(':')[0], title: id }) as PartnerOuting;
const answer = (items: PartnerOuting[], total = items.length): PartnerOutingsAnswer => ({
  total,
  items,
  sources: [{ source: 'skitour', status: 'ok', last_success_at: '2026-11-24T10:15:00+00:00' }],
});

// a request resolved by hand, rejecting with a cancellation when its signal is aborted
function deferred(signal?: AbortSignal) {
  let resolve!: (value: PartnerOutingsAnswer) => void;
  const promise = new Promise<PartnerOutingsAnswer>((res, rej) => {
    resolve = res;
    signal?.addEventListener('abort', () => rej(new HttpError('canceled', 'ERR_CANCELED', {})));
  });
  return { promise, resolve };
}

describe('partner outings store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });

  it('loads with the filters and the language', async () => {
    getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23')], 57));
    const store = usePartnerOutingsStore();
    store.filters = { ...emptyFilters(), areas: [1, 2], activities: ['skitouring'], bbox: null };

    const loading = store.load('fr');
    expect(store.loading).toBe(true);
    await loading;

    expect(getAll).toHaveBeenCalledWith(
      {
        a: [1, 2],
        act: ['skitouring'],
        date: expect.stringMatching(/^\d{4}-\d\d-\d\d,\d{4}-\d\d-\d\d$/),
        limit: 200,
        pl: 'fr',
      },
      expect.any(AbortSignal)
    );
    expect(store.loading).toBe(false);
    expect(store.items.map((item) => item.id)).toEqual(['skitour:1']);
    expect(store.total).toBe(57);
    expect(store.sources[0].source).toBe('skitour');
    expect(store.error).toBeNull();
  });

  it('never lets a stale answer overwrite the last load', async () => {
    const second = deferred();
    getAll.mockImplementationOnce((_query, signal) => deferred(signal).promise);
    getAll.mockReturnValueOnce(second.promise);
    const store = usePartnerOutingsStore();

    const stale = store.load('fr');
    const signal = getAll.mock.calls[0][1];
    const fresh = store.load('fr');
    expect(signal?.aborted).toBe(true);

    second.resolve(answer([outing('c2c:2', '2026-11-22')]));
    await Promise.all([fresh, stale]);

    expect(store.items.map((item) => item.id)).toEqual(['c2c:2']);
    expect(store.loading).toBe(false);
    expect(store.error).toBeNull();
  });

  it('ignores the answer of a request resolved after a newer one was started', async () => {
    const first = deferred();
    const second = deferred();
    getAll.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const store = usePartnerOutingsStore();

    const stale = store.load();
    const fresh = store.load();
    first.resolve(answer([outing('skitour:1', '2026-11-23')]));
    await stale;
    expect(store.items).toEqual([]);
    expect(store.loading).toBe(true);

    second.resolve(answer([outing('c2c:2', '2026-11-22')]));
    await fresh;
    expect(store.items.map((item) => item.id)).toEqual(['c2c:2']);
    expect(store.loading).toBe(false);
  });

  it('aborts a load still running when the page is left, and records nothing of it', async () => {
    const store = usePartnerOutingsStore();
    let signal: AbortSignal | undefined;
    const request = deferred();
    getAll.mockImplementationOnce((_query, s) => {
      signal = s;
      return request.promise;
    });
    const loading = store.load();
    store.leave();
    expect(signal?.aborted).toBe(true);
    expect(store.loading).toBe(false);
    request.resolve(answer([outing('skitour:1', '2026-11-23')]));
    await loading;
    expect(store.items).toEqual([]);
  });

  it('keeps the error, with no outings', async () => {
    const store = usePartnerOutingsStore();
    getAll.mockResolvedValueOnce(answer([outing('skitour:1', '2026-11-23')]));
    await store.load();

    const failure = new Error('503');
    getAll.mockRejectedValueOnce(failure);
    await store.load();

    expect(store.error).toBe(failure);
    expect(store.items).toEqual([]);
    expect(store.total).toBe(0);
    expect(store.loading).toBe(false);

    getAll.mockResolvedValueOnce(answer([]));
    await store.load();
    expect(store.error).toBeNull();
  });

  it('sorts the outings of a day from the centre, those without a location last in the order of the API', async () => {
    const at = (id: string, lonLat: number[]) => ({
      ...outing(id, '2026-11-23'),
      geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat(lonLat) }), quality: 'start' },
    });
    getAll.mockResolvedValue(
      answer([
        outing('skitour:nowhere', '2026-11-23'),
        at('skitour:far', [8, 46]),
        outing('gulliver:nowhere', '2026-11-23'),
        at('c2c:close', [6.6, 45.8]),
        at('gulliver:mid', [7, 45.8]),
      ])
    );
    const store = usePartnerOutingsStore();
    await store.load();
    const day = () => store.itemsByDate['2026-11-23'].map((item) => item.id);

    // from the Alps, by default
    expect(day()).toEqual(['c2c:close', 'gulliver:mid', 'skitour:far', 'skitour:nowhere', 'gulliver:nowhere']);
    // from where the map was moved to
    store.center = [8, 46];
    expect(day()).toEqual(['skitour:far', 'gulliver:mid', 'c2c:close', 'skitour:nowhere', 'gulliver:nowhere']);
  });

  it('has weeks of 7 days, back from today', () => {
    const today = new Date(2026, 11, 4, 9);
    expect(weekRange(0, today)).toBe('2026-11-28,2026-12-04');
    expect(weekRange(1, today)).toBe('2026-11-21,2026-11-27');
    // across a month
    expect(weekRange(0, new Date(2026, 2, 3))).toBe('2026-02-25,2026-03-03');
  });

  it('loads the pages of a week that has more outings than one request, up to a limit', async () => {
    const page = (offset: number, count: number) =>
      Array.from({ length: count }, (_, i) => outing(`skitour:${offset + i}`, '2026-11-23'));
    getAll.mockImplementation(async (query) => answer(page(query?.offset ?? 0, PAGE_SIZE), 450));
    const store = usePartnerOutingsStore();
    await store.load();
    expect(getAll.mock.calls.map(([query]) => query?.offset)).toEqual([undefined, PAGE_SIZE, 2 * PAGE_SIZE]);
    expect(store.items).toHaveLength(3 * PAGE_SIZE);

    getAll.mockClear();
    getAll.mockImplementation(async (query) => answer(page(query?.offset ?? 0, PAGE_SIZE), 100_000));
    await store.load();
    expect(getAll).toHaveBeenCalledTimes(MAX_PAGES);
  });

  it('adds one more week to the outings listed, and starts from one week when the filters change', async () => {
    getAll.mockResolvedValueOnce(answer([outing('skitour:1', '2026-11-30')]));
    const store = usePartnerOutingsStore();
    await store.load();
    expect(store.weeks).toBe(1);
    expect(store.since).toBe(weekRange(0).split(',')[0]);

    getAll.mockResolvedValueOnce(answer([outing('skitour:1', '2026-11-30'), outing('gulliver:2', '2026-11-25')]));
    await store.loadMoreWeek('fr');
    expect(getAll.mock.calls[1][0]).toMatchObject({ date: weekRange(1), pl: 'fr' });
    expect(store.items.map((item) => item.id)).toEqual(['skitour:1', 'gulliver:2']);
    expect(store.weeks).toBe(2);
    expect(store.since).toBe(weekRange(1).split(',')[0]);

    // a failure keeps the list
    getAll.mockRejectedValueOnce(new Error('boom'));
    await store.loadMoreWeek();
    expect(store.weeks).toBe(2);
    expect(store.error).toBeNull();
    expect(store.loadingMore).toBe(false);

    getAll.mockResolvedValueOnce(answer([outing('c2c:3', '2026-12-01')]));
    await store.load();
    expect(store.weeks).toBe(1);
    expect(store.items.map((item) => item.id)).toEqual(['c2c:3']);
  });

  it('drops one more week still loading when the filters load again', async () => {
    getAll.mockResolvedValueOnce(answer([outing('skitour:1', '2026-11-30')]));
    const store = usePartnerOutingsStore();
    await store.load();

    getAll.mockImplementationOnce((_query, signal) => deferred(signal).promise);
    const more = store.loadMoreWeek();
    getAll.mockResolvedValueOnce(answer([outing('c2c:3', '2026-12-01')]));
    await store.load();
    await more;
    expect(store.items.map((item) => item.id)).toEqual(['c2c:3']);
    expect(store.weeks).toBe(1);
  });

  it('groups the outings by date, newest first, keeping the order of the API', async () => {
    getAll.mockResolvedValue(
      answer([
        outing('skitour:1', '2026-11-22'),
        outing('c2c:2', '2026-11-23'),
        outing('skitour:3', '2026-11-23'),
        outing('gulliver:4', '2026-11-21'),
        outing('c2c:5', '2026-11-23'),
      ])
    );
    const store = usePartnerOutingsStore();
    await store.load();

    expect(Object.keys(store.itemsByDate)).toEqual(['2026-11-23', '2026-11-22', '2026-11-21']);
    expect(store.itemsByDate['2026-11-23'].map((item) => item.id)).toEqual(['c2c:2', 'skitour:3', 'c2c:5']);
  });

  describe('route query', () => {
    it('reads a and act', () => {
      const store = usePartnerOutingsStore();
      store.fromRouteQuery({ a: '14295,14296', act: 'skitouring,snowshoeing' });

      expect(store.filters).toEqual({
        ...emptyFilters(),
        areas: [14295, 14296],
        activities: ['skitouring', 'snowshoeing'],
      });
    });

    it('drops what is not valid, and accepts repeated parameters', () => {
      const store = usePartnerOutingsStore();
      store.fromRouteQuery({ a: ['1', 'x', '-3', '2.5', ''], act: [null, 'skitouring'] });

      expect(store.filters).toEqual({ ...emptyFilters(), areas: [1], activities: ['skitouring'] });
    });

    it('clears the filters when the query has none', () => {
      const store = usePartnerOutingsStore();
      store.filters = {
        areas: [1],
        activities: ['skitouring'],
        bbox: [1, 2, 3, 4],
        steep: true,
        sources: ['c2c'],
        q: 'x',
      };
      store.fromRouteQuery({});

      expect(store.filters).toEqual(emptyFilters());
    });

    it('writes a and act, leaving out the empty filters', () => {
      const store = usePartnerOutingsStore();
      expect(store.toRouteQuery()).toEqual({});

      store.filters = { ...emptyFilters(), areas: [1, 2], activities: [], bbox: null };
      expect(store.toRouteQuery()).toEqual({ a: '1,2' });

      store.filters = { ...emptyFilters(), areas: [], activities: ['skitouring', 'snowshoeing'], bbox: null };
      expect(store.toRouteQuery()).toEqual({ act: 'skitouring,snowshoeing' });
    });

    it('reads and writes the extent of the map (bbox, EPSG:3857), when it is four increasing numbers', () => {
      const store = usePartnerOutingsStore();
      store.fromRouteQuery({ bbox: '700000,5700000,800000,5800000' });
      expect(store.filters.bbox).toEqual([700000, 5700000, 800000, 5800000]);
      expect(store.toRouteQuery()).toEqual({ bbox: '700000,5700000,800000,5800000' });

      for (const bad of ['1,2,3', 'a,b,c,d', '5,5,1,1', '']) {
        store.fromRouteQuery({ bbox: bad });
        expect(store.filters.bbox).toBeNull();
      }
    });

    it('sends the extent to the API', async () => {
      getAll.mockResolvedValue(answer([], 0));
      const store = usePartnerOutingsStore();
      store.filters = { ...emptyFilters(), areas: [], activities: [], bbox: [1, 2, 3, 4] };
      await store.load();
      expect(getAll).toHaveBeenCalledWith(expect.objectContaining({ bbox: [1, 2, 3, 4] }), expect.any(AbortSignal));
    });

    it('reads and writes steep (1, true or on), the sources and the text', () => {
      const store = usePartnerOutingsStore();
      store.fromRouteQuery({ steep: '1', sources: 'c2c,skitour', q: ' Étendard ' });
      expect(store.filters).toMatchObject({ steep: true, sources: ['c2c', 'skitour'], q: 'Étendard' });
      expect(store.toRouteQuery()).toEqual({ steep: '1', sources: 'c2c,skitour', q: 'Étendard' });

      for (const value of ['true', 'on']) {
        store.fromRouteQuery({ steep: value });
        expect(store.filters.steep).toBe(true);
      }
      for (const value of ['0', 'false', '']) {
        store.fromRouteQuery({ steep: value });
        expect(store.filters.steep).toBe(false);
      }
      expect(store.toRouteQuery()).toEqual({});
    });

    it('sends steep and the sources to the API, only when they filter', async () => {
      getAll.mockResolvedValue(answer([], 0));
      const store = usePartnerOutingsStore();
      await store.load();
      expect(getAll.mock.calls[0][0]).toMatchObject({ steep: undefined, sources: undefined });

      store.filters = { ...emptyFilters(), steep: true, sources: ['c2c', 'gulliver'] };
      await store.load();
      expect(getAll.mock.calls[1][0]).toMatchObject({ steep: true, sources: ['c2c', 'gulliver'] });
    });

    it('round-trips', () => {
      const store = usePartnerOutingsStore();
      const query = { a: '14295,14296', act: 'skitouring' };
      store.fromRouteQuery(query);

      expect(store.toRouteQuery()).toEqual(query);
    });
  });

  describe('text filter', () => {
    const titled = (id: string, title: string, extra: Partial<PartnerOuting> = {}) =>
      ({ ...outing(id, '2026-11-23'), title, areas: [], author: null, region: null, ...extra }) as PartnerOuting;

    it('keeps the loaded outings that hold every word, ignoring case and accents, without a request', async () => {
      getAll.mockResolvedValue(
        answer([
          titled('skitour:1', "Pic de l'Étendard par le glacier"),
          titled('skitour:2', 'Pointe de Chalune'),
          titled('gulliver:3', 'Monte Rosa', { areas: [{ document_id: 1, area_type: 'range', title: 'Étendard' }] }),
          titled('gulliver:4', 'Canalone', { author: { name: 'Etienne' }, region: 'Valle Etendard' }),
        ])
      );
      const store = usePartnerOutingsStore();
      await store.load();
      getAll.mockClear();

      store.filters = { ...store.filters, q: 'etendard' };
      expect(store.visibleItems.map((item) => item.id)).toEqual(['skitour:1', 'gulliver:3', 'gulliver:4']);
      store.filters = { ...store.filters, q: 'PIC glacier' };
      expect(store.visibleItems.map((item) => item.id)).toEqual(['skitour:1']);
      expect(
        Object.values(store.itemsByDate)
          .flat()
          .map((item) => item.id)
      ).toEqual(['skitour:1']);
      store.filters = { ...store.filters, q: 'etienne' };
      expect(store.visibleItems.map((item) => item.id)).toEqual(['gulliver:4']);
      store.filters = { ...store.filters, q: '  ' };
      expect(store.visibleItems).toHaveLength(4);
      expect(getAll).not.toHaveBeenCalled();
    });
  });

  describe('source chips', () => {
    it('offers c2c, the sources of the list of sources and those of the answer', async () => {
      getAll.mockResolvedValue(answer([]));
      const store = usePartnerOutingsStore();
      store.sourceSites = { gulliver: { source: 'gulliver', status: 'ok', last_success_at: null } };
      await store.load();
      expect(store.sourceIds).toEqual(['c2c', 'gulliver', 'skitour']);
    });

    it('toggles a source: all on is no filter, and never all off', () => {
      const store = usePartnerOutingsStore();
      store.sourceSites = {
        gulliver: { source: 'gulliver', status: 'ok', last_success_at: null },
        skitour: { source: 'skitour', status: 'ok', last_success_at: null },
      };
      expect(store.sourceIds).toEqual(['c2c', 'gulliver', 'skitour']);

      store.toggleSource('skitour');
      expect(store.filters.sources).toEqual(['c2c', 'gulliver']);
      store.toggleSource('c2c');
      expect(store.filters.sources).toEqual(['gulliver']);
      store.toggleSource('gulliver');
      expect(store.filters.sources).toEqual([]);
      store.toggleSource('c2c');
      store.toggleSource('skitour');
      expect(store.filters.sources).toEqual(['gulliver']);
      store.toggleSource('c2c');
      store.toggleSource('skitour');
      expect(store.filters.sources).toEqual([]);
    });
  });

  describe('new since last visit', () => {
    beforeEach(() => window.localStorage.clear());
    afterEach(() => vi.useRealTimers());

    it('marks nothing at the first visit, then what the source did not show before', async () => {
      getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23'), outing('skitour:2', '2026-11-23')]));
      await usePartnerOutingsStore().load();
      expect(usePartnerOutingsStore().newIds).toEqual([]);

      // another visit: a new pinia (a new page), the stored visit is older than the gap
      vi.useFakeTimers({ now: Date.now() + 3600_000 });
      setActivePinia(createPinia());
      getAll.mockResolvedValue(
        answer([outing('skitour:3', '2026-11-24'), outing('skitour:2', '2026-11-23'), outing('c2c:9', '2026-11-24')])
      );
      const store = usePartnerOutingsStore();
      await store.load();
      // c2c has no earlier visit: only skitour:3 is new
      expect(store.newIds).toEqual(['skitour:3']);

      store.onlyNew = true;
      expect(store.visibleItems.map((item) => item.id)).toEqual(['skitour:3']);
    });

    it('keeps its baseline when the page loads again within the visit', async () => {
      getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23')]));
      await usePartnerOutingsStore().load();
      vi.useFakeTimers({ now: Date.now() + 3600_000 });
      setActivePinia(createPinia());
      getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23'), outing('skitour:2', '2026-11-24')]));
      await usePartnerOutingsStore().load();
      expect(usePartnerOutingsStore().newIds).toEqual(['skitour:2']);

      // a filter changes: the new outing stays new, it is not marked as seen by the first load
      await usePartnerOutingsStore().load();
      expect(usePartnerOutingsStore().newIds).toEqual(['skitour:2']);

      // a reload of the page, five minutes later: the same visit, the same comparison
      vi.setSystemTime(Date.now() + 5 * 60_000);
      setActivePinia(createPinia());
      await usePartnerOutingsStore().load();
      expect(usePartnerOutingsStore().newIds).toEqual(['skitour:2']);
    });

    it('compares with the visit that ended when the page is entered again in the same store, after the gap', async () => {
      const store = usePartnerOutingsStore();
      getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23')]));
      await store.load();

      vi.useFakeTimers({ now: Date.now() + 3600_000 });
      store.startVisit();
      getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23'), outing('skitour:2', '2026-11-24')]));
      await store.load();
      expect(store.newIds).toEqual(['skitour:2']);

      // back after the gap, in the same store: skitour:2 was shown by the visit that ended, so it is no longer new
      vi.setSystemTime(Date.now() + 20 * 60_000);
      store.startVisit();
      await store.load();
      expect(store.newIds).toEqual([]);
    });

    it('keeps the comparison when the page is entered again within the visit, in the same store', async () => {
      const store = usePartnerOutingsStore();
      getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23')]));
      await store.load();

      vi.useFakeTimers({ now: Date.now() + 3600_000 });
      store.startVisit();
      getAll.mockResolvedValue(answer([outing('skitour:1', '2026-11-23'), outing('skitour:2', '2026-11-24')]));
      await store.load();

      vi.setSystemTime(Date.now() + 5 * 60_000);
      store.startVisit();
      await store.load();
      expect(store.newIds).toEqual(['skitour:2']);
    });

    it('records only the outings the text filter shows', async () => {
      const titled = (id: string, title: string) =>
        ({ ...outing(id, '2026-11-23'), title, areas: [], author: null, region: null }) as PartnerOuting;
      const store = usePartnerOutingsStore();
      store.filters = { ...store.filters, q: 'glacier' };
      getAll.mockResolvedValue(answer([titled('skitour:1', 'Glacier'), titled('skitour:2', 'Forest')]));
      await store.load();

      // the next visit: Forest was hidden by the text filter, so it was never shown and is new
      vi.useFakeTimers({ now: Date.now() + 3600_000 });
      setActivePinia(createPinia());
      const next = usePartnerOutingsStore();
      getAll.mockResolvedValue(answer([titled('skitour:0', 'Glacier'), titled('skitour:2', 'Forest')]));
      await next.load();
      expect(next.newIds).toEqual(['skitour:0', 'skitour:2']);
    });

    it('records an outing when the text filter starts to show it', async () => {
      const titled = (id: string, title: string) =>
        ({ ...outing(id, '2026-11-23'), title, areas: [], author: null, region: null }) as PartnerOuting;
      const store = usePartnerOutingsStore();
      store.filters = { ...store.filters, q: 'glacier' };
      getAll.mockResolvedValue(answer([titled('skitour:1', 'Glacier'), titled('skitour:2', 'Forest')]));
      await store.load();

      store.filters = { ...store.filters, q: '' };
      store.recordShown();

      vi.useFakeTimers({ now: Date.now() + 3600_000 });
      setActivePinia(createPinia());
      const next = usePartnerOutingsStore();
      getAll.mockResolvedValue(answer([titled('skitour:2', 'Forest')]));
      await next.load();
      expect(next.newIds).toEqual([]);
    });
  });

  describe('tracks', () => {
    const httpError = (status: number) =>
      new HttpError('failed', 'ERR_BAD_REQUEST', {}, httpResponse({ data: null, status }));

    it('loads the track of an outing once, and keeps it', async () => {
      const store = usePartnerOutingsStore();
      getTrack.mockResolvedValue(track());
      const [first, second] = await Promise.all([store.loadTrack('gulliver:1'), store.loadTrack('gulliver:1')]);
      expect(first).toEqual(track());
      expect(second).toEqual(track());
      expect(await store.loadTrack('gulliver:1')).toEqual(track());
      expect(getTrack).toHaveBeenCalledTimes(1);
      expect(getTrack).toHaveBeenCalledWith('gulliver:1');
      expect(store.tracks['gulliver:1']).toEqual(track());
    });

    it('remembers that an outing has no track (404), and tries again after another failure', async () => {
      const store = usePartnerOutingsStore();
      getTrack.mockRejectedValueOnce(httpError(404));
      expect(await store.loadTrack('gulliver:1')).toBeNull();
      expect(await store.loadTrack('gulliver:1')).toBeNull();
      expect(getTrack).toHaveBeenCalledTimes(1);
      expect(store.tracks).toEqual({ 'gulliver:1': null });

      getTrack.mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(track());
      expect(await store.loadTrack('gulliver:2')).toBeNull();
      expect('gulliver:2' in store.tracks).toBe(false);
      expect(await store.loadTrack('gulliver:2')).toEqual(track());
      expect(getTrack).toHaveBeenCalledTimes(3);
    });
  });
});
