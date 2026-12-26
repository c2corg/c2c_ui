import { describe, expect, it } from 'vitest';
import type { RouteLocationNormalized, RouterScrollBehavior } from 'vue-router';

import router from './router';

import { MAP_STATE_URL_KEYS } from '@/components/map/map-url-keys';
import bus from '@/js/event-bus';
import { queryFromState, stateFromQuery } from '@/views/portals/conditions/conditions-query';

// what the scroll behavior gives: a position, false or nothing
type ScrollResult = Awaited<ReturnType<RouterScrollBehavior>>;

const scrollBehavior = router.options.scrollBehavior!;
const route = (hash = '', query = {}, path = '/routes/1') =>
  ({ hash, query, path, meta: router.resolve(path).meta }) as RouteLocationNormalized;
// the saved position, given back once the view triggers the scroll
const savedPosition = (top: number) => scrollBehavior(route(), route(), { left: 0, top }) as Promise<ScrollResult>;

describe('router scroll behavior', () => {
  it('scrolls to the top of a new page at once', () => {
    expect(scrollBehavior(route(), route(), null)).toEqual({ left: 0, top: 0 });
  });

  it('keeps the position when the map writes its settings in the URL, or a list its view', () => {
    expect(scrollBehavior(route('', { act: 'hiking', view: 'map' }), route('', { act: 'hiking' }), null)).toBe(false);
    expect(scrollBehavior(route('', { layer: 'esri' }), route(), null)).toBe(false);
    expect(scrollBehavior(route('', { slopes: 'ign' }), route('', { slopes: 'ign,swiss' }), null)).toBe(false);
    expect(scrollBehavior(route('', { bbox: '1,2,3,4' }), route('', { bbox: '1,2,3,4', pin: 'left' }), null)).toBe(
      false
    );
  });

  it('restores the saved position at once, back or forward between map settings of the same page', () => {
    const saved = { left: 0, top: 200 };
    expect(scrollBehavior(route('', { layer: 'esri' }), route(), saved)).toEqual(saved);
    // nothing left waiting for the view to trigger the scroll
    expect(bus.all.get('trigger-scroll') ?? []).toEqual([]);
  });

  it('stays where it is when the map moves: only the bbox of the query changes, as a pinch zoom on a phone does', () => {
    expect(scrollBehavior(route('', { bbox: '1,2,3,4' }), route('', { bbox: '5,6,7,8' }), null)).toBe(false);
    expect(scrollBehavior(route('', { bbox: '1,2,3,4' }), route(), null)).toBe(false);
    expect(scrollBehavior(route('', { view: 'map', bbox: '1,2,3,4' }), route('', { view: 'map' }), null)).toBe(false);
    // not on another page, nor with another search filter
    expect(scrollBehavior(route('', { bbox: '1,2,3,4' }), route('', {}, '/routes/2'), null)).toEqual({
      left: 0,
      top: 0,
    });
    expect(scrollBehavior(route('', { bbox: '1,2,3,4', act: 'hiking' }), route(), null)).toEqual({ left: 0, top: 0 });
  });

  it('stays where it is when the user chooses a layer: any key of the state of the map, alone or together', () => {
    // the settings of the map, the view of a list
    const changes: Record<string, string>[] = [
      { layer: 'esri' },
      { slopes: 'ign,swiss' },
      { overlays: 'outings' },
      { waypoints: '1' },
      { protection: '0' },
      { pin: 'left' },
      { view: 'map' },
      { monochrome: 'true' },
      { bbox: '1,2,3,4' },
    ];
    for (const change of changes) {
      expect(scrollBehavior(route('', change), route(), null)).toBe(false);
      expect(scrollBehavior(route('', {}), route('', change), null)).toBe(false);
    }
    expect(scrollBehavior(route('', Object.assign({}, ...changes)), route(), null)).toBe(false);
    // every key of the list is one of them
    expect(MAP_STATE_URL_KEYS).toEqual(expect.arrayContaining(changes.flatMap((change) => Object.keys(change))));
    // but not with a search filter of a list changed too, nor on another page
    expect(scrollBehavior(route('', { overlays: 'bulletins', act: 'hiking' }), route(), null)).toEqual({
      left: 0,
      top: 0,
    });
    expect(scrollBehavior(route('', { overlays: 'bulletins' }), route('', {}, '/yeti'), null)).toEqual({
      left: 0,
      top: 0,
    });
  });

  it('stays where it is when a page changes a display key of its own (meta.displayQueryKeys)', () => {
    const stations = (query = {}) => route('', query, '/snow-stations-images');
    expect(scrollBehavior(stations({ open: 'pyrenees,corsica' }), stations({ open: 'pyrenees' }), null)).toBe(false);
    expect(scrollBehavior(stations(), stations({ open: 'pyrenees' }), null)).toBe(false);
    // the filters and the sort of the conditions: all the keys that page writes
    const all = {
      q: 'a',
      c: 'FR',
      danger: '1',
      snow: '5',
      km: '10',
      days: '1',
      alt: '1500',
      sort: '-snow',
      group: '0',
    };
    expect(queryFromState(stateFromQuery(all))).toEqual(all);
    expect(scrollBehavior(route('', all, '/conditions'), route('', {}, '/conditions'), null)).toBe(false);
    // not on a page without it
    expect(scrollBehavior(route('', { open: 'pyrenees' }), route(), null)).toEqual({ left: 0, top: 0 });
  });

  it('stays where it is when the open tab of Yeti changes', () => {
    const yeti = (query = {}) => route('', query, '/yeti');
    expect(scrollBehavior(yeti({ tab: 'meteo' }), yeti(), null)).toBe(false);
    expect(scrollBehavior(yeti({ bulletin: 'FR-03' }), yeti({ tab: 'risk' }), null)).toBe(false);
  });

  it('scrolls to the top when other parameters change, as a new page of a list', () => {
    expect(scrollBehavior(route('', { offset: '30' }), route(), null)).toEqual({ left: 0, top: 0 });
    expect(scrollBehavior(route('', { offset: '30', layer: 'esri' }), route(), null)).toEqual({ left: 0, top: 0 });
    expect(scrollBehavior(route('', { layer: 'esri' }), route('', {}, '/routes/2'), null)).toEqual({ left: 0, top: 0 });
  });

  it('scrolls to the top of the same page navigated to again', () => {
    expect(scrollBehavior(route(), route(), null)).toEqual({ left: 0, top: 0 });
  });

  it('lets the document view handle anchors', () => {
    expect(scrollBehavior(route('#gear'), route(), null)).toBe(false);
  });

  it('restores the saved position once the view has its data (trigger-scroll)', async () => {
    let resolved: ScrollResult | null = null;
    savedPosition(1200).then((position) => (resolved = position));

    await Promise.resolve();
    expect(resolved).toBe(null);

    bus.emit('trigger-scroll');
    await Promise.resolve();
    expect(resolved).toEqual({ left: 0, top: 1200 });
    expect(bus.all.get('trigger-scroll')).toEqual([]);
  });

  it('restores the saved position at once on a view that does not trigger the scroll', () => {
    const saved = { left: 0, top: 0 };
    expect(scrollBehavior(route('', {}, '/'), route(), saved)).toEqual(saved);
    expect(scrollBehavior(route('', {}, '/topoguide'), route(), { left: 0, top: 400 })).toEqual({ left: 0, top: 400 });
    expect(bus.all.get('trigger-scroll') ?? []).toEqual([]);
  });

  it('waits for the trigger on the lists and the versions of documents', () => {
    for (const path of ['/routes', '/outings/version/1/fr/2']) {
      expect(scrollBehavior(route('', {}, path), route(), { left: 0, top: 400 })).toBeInstanceOf(Promise);
    }
    bus.all.delete('trigger-scroll');
  });

  it('does not give the saved position to the next page when the previous one never triggered the scroll', async () => {
    let resolved: ScrollResult | null = null;
    savedPosition(1200).then((position) => (resolved = position));

    // the user leaves before the view triggers the scroll, for a new page
    expect(scrollBehavior(route(), route(), null)).toEqual({ left: 0, top: 0 });

    // the new page has its data
    bus.emit('trigger-scroll');
    await Promise.resolve();
    expect(resolved).toBe(null);
    expect(bus.all.get('trigger-scroll')).toEqual([]);
  });

  it('restores the position of the last page when several are waiting', async () => {
    const resolved: ScrollResult[] = [];
    savedPosition(1200).then((position) => resolved.push(position));
    savedPosition(300).then((position) => resolved.push(position));

    bus.emit('trigger-scroll');
    await Promise.resolve();
    expect(resolved).toEqual([{ left: 0, top: 300 }]);
  });
});

describe('the paths of the topographic maps', () => {
  it('are /papermaps, /map being the map of the site; the former /maps paths lead there', () => {
    expect(router.resolve({ name: 'map', params: { id: 1, lang: 'fr' } }).path).toBe('/papermaps/1/fr');
    expect(router.resolve('/map').name).toBe('waypoints-map');
    const redirect = router.getRoutes().find((record) => record.path.startsWith('/maps'))!.redirect as (
      to: RouteLocationNormalized
    ) => string;
    expect(redirect(router.resolve('/maps/12/fr/a-title?x=1#h') as RouteLocationNormalized)).toBe(
      '/papermaps/12/fr/a-title?x=1#h'
    );
  });
});

describe('the ski game', () => {
  it('is at /schuss, loaded when opened only', () => {
    const record = router.getRoutes().find((route) => route.name === 'schuss')!;

    expect(router.resolve('/schuss').name).toBe('schuss');
    // a function importing the view: not in the start of the app
    expect(typeof record.components!.default).toBe('function');
  });
});
