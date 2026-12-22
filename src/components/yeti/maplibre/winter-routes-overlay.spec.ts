import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { ICON_MIN_ZOOM_MAPLIBRE } from './bulletins-overlay';
import { fakeHost } from './overlay-test-utils';
import { featureInfoUrl, routeInDegrees, tilesUrl, winterRoutesOverlay } from './winter-routes-overlay';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import type { WinterRoute } from '@/components/yeti/yetix-types';
import { fromLonLat, toLonLat } from '@/js/geo/projection';

const anchors: MapAnchors = { overlays: 'filter-outline', lines: 'documents', points: 'points', top: undefined };
const newMap = () =>
  new FakeMap({
    container: document.createElement('div'),
    style: {
      version: 8,
      sources: {},
      layers: ['filter-outline', 'documents', 'points'].map((id) => ({ id, type: 'line', source: 's' })),
    },
  } as never);

const route = (
  id: number,
  coordinates: number[][] = [
    [6, 45],
    [6.1, 45.1],
  ]
): WinterRoute => ({
  type: 'Feature',
  properties: { id, name: `Route ${id}` },
  geometry: { type: 'LineString', coordinates },
});
const routeResponse = (...features: WinterRoute[]) => Response.json({ type: 'FeatureCollection', features });
const answer = (...features: WinterRoute[]) => Promise.resolve(routeResponse(...features));

const click = (map: FakeMap, handler: { onClick?: (...args: never[]) => unknown }, shiftKey = false) =>
  handler.onClick!(
    { originalEvent: { shiftKey }, point: { x: 10, y: 20 }, lngLat: { lng: 6, lat: 45 } } as never,
    [] as never
  );

beforeEach(resetMocks);
afterEach(() => vi.restoreAllMocks());

describe('winterRoutesOverlay', () => {
  it('adds the tiles and the selection over the overlays, under the documents, hidden, and its button among the overlays', () => {
    const map = newMap();
    const Yetix = useYetixStore();
    winterRoutesOverlay((text) => text).add(map as never, anchors, fakeHost());
    // the tiles over the regions of the bulletins (the overlays) and under the documents, with the selection
    expect(map.style.layers.map((layer) => layer.id)).toEqual([
      'filter-outline',
      'yeti-winter-routes',
      'yeti-winter-routes-selected-halo',
      'yeti-winter-routes-selected',
      'documents',
      'points',
    ]);
    expect(map.layout['yeti-winter-routes'].visibility).toBe('none');
    expect(Yetix.overlaysLayersSelector[1]).toMatchObject({ id: 'winter-route', title: 'Winter hiking routes' });
  });
  it('shows the tiles from the zoom of the diamonds of the bulletins, and asks nothing under it', () => {
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    winterRoutesOverlay((text) => text).add(map as never, anchors, host);
    expect(map.style.layers.find((layer) => layer.id === 'yeti-winter-routes')).toMatchObject({
      minzoom: ICON_MIN_ZOOM_MAPLIBRE,
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => answer(route(1)));
    Yetix.setShowWinterRoute(true);
    map.setZoom(ICON_MIN_ZOOM_MAPLIBRE - 1);
    click(map, host.handlers[0]);
    expect(fetchSpy).not.toHaveBeenCalled();
    map.setZoom(ICON_MIN_ZOOM_MAPLIBRE + 1);
    click(map, host.handlers[0]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
  it('shows its layers and the legend when shown, and takes the legend away when hidden', async () => {
    const map = newMap();
    const Yetix = useYetixStore();
    winterRoutesOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setShowWinterRoute(true);
    await nextTick();
    expect(map.layout['yeti-winter-routes-selected'].visibility).toBe('visible');
    expect(Yetix.winterRouteLegend).toHaveLength(2);
    Yetix.setShowWinterRoute(false);
    await nextTick();
    expect(map.layout['yeti-winter-routes'].visibility).toBe('none');
    expect(Yetix.winterRouteLegend).toBeNull();
  });
  it('credits Petzl while winter routes are enabled and clears the credit on hide and removal', async () => {
    const host = fakeHost();
    const overlay = winterRoutesOverlay((text) => text);
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    overlay.add(newMap() as never, anchors, host);
    expect(host.setAttributions).toHaveBeenLastCalledWith('yeti-winter-routes', [expect.stringContaining('© PETZL')]);

    Yetix.setShowWinterRoute(false);
    await nextTick();
    expect(host.setAttributions).toHaveBeenLastCalledWith('yeti-winter-routes', []);

    Yetix.setShowWinterRoute(true);
    await nextTick();
    overlay.remove();
    expect(host.setAttributions).toHaveBeenLastCalledWith('yeti-winter-routes', []);
  });
  it('draws the routes of the store', async () => {
    const map = newMap();
    const Yetix = useYetixStore();
    winterRoutesOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setWinterRoutes([route(1)]);
    await nextTick();
    expect((map.data['yeti-winter-routes-selected'] as GeoJSON.FeatureCollection).features).toHaveLength(1);
  });
  it('asks the WMS what is under a click, and selects the route; shift adds a route or takes one away', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    winterRoutesOverlay((text) => text).add(map as never, anchors, host);
    const [handler] = host.handlers;
    expect(handler.priority).toBe(45);

    // hidden: no question
    click(map, handler);
    expect(fetchSpy).not.toHaveBeenCalled();

    Yetix.setShowWinterRoute(true);
    fetchSpy.mockImplementation(() => answer(route(1)));
    expect(click(map, handler)).toBe(false);
    await flushPromises();
    expect(fetchSpy.mock.calls[0][0]).toContain('request=GetFeatureInfo');
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([1]);

    // without shift, the selection starts again
    fetchSpy.mockImplementation(() => answer(route(2)));
    click(map, handler);
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([2]);

    // shift adds
    fetchSpy.mockImplementation(() => answer(route(3)));
    click(map, handler, true);
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([2, 3]);

    // shift on a route selected takes it away
    fetchSpy.mockImplementation(() => answer(route(2)));
    click(map, handler, true);
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([3]);

    // a click on nothing clears it
    fetchSpy.mockImplementation(() => answer());
    click(map, handler);
    await flushPromises();
    expect(Yetix.winterRoutes).toEqual([]);
  });
  it('does not close the card that a later click opened, when its answer comes', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    const [handler] = host.handlers;
    let reply!: (value: Response) => void;
    fetchSpy.mockImplementationOnce(() => new Promise<Response>((resolve) => (reply = resolve)));
    click(undefined as never, handler);
    // another overlay takes the next click and opens its card: with shift, which keeps the selection asked
    host.click(true);
    reply(routeResponse(route(1)));
    await flushPromises();
    expect(host.popup.close).not.toHaveBeenCalled();
    // the selection is still the answer to its click
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([1]);
  });
  it('drops the answer when a later click that it did not get came, or another sheet, or the layer hidden', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    const replies: ((value: Response) => void)[] = [];
    fetchSpy.mockImplementation(() => new Promise<Response>((resolve) => replies.push(resolve)));
    const ask = async (then: () => void) => {
      click(undefined as never, host.handlers[0]);
      then();
      await nextTick();
      replies.at(-1)!(routeResponse(route(1)));
      await flushPromises();
    };
    // an icon over the route takes the next click, before this handler
    await ask(() => host.click());
    // a sheet opened from a list
    await ask(() => host.state.resets++);
    await ask(() => Yetix.setShowWinterRoute(false));
    expect(Yetix.winterRoutes).toEqual([]);
    expect(host.popup.close).not.toHaveBeenCalled();
  });
  it('leaves the click to a document or a track under the pointer, and selects nothing on a map without selection', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => answer(route(1)));
    const host = fakeHost();
    useYetixStore().setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    host.hasDocumentAt.mockReturnValueOnce(true);
    click(undefined as never, host.handlers[0]);
    host.state.skiRoutesSelectable = false;
    click(undefined as never, host.handlers[0]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it('is hidden, without legend nor credit nor selection, where the map does not offer it', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(map as never, anchors, host);
    Yetix.setWinterRoutes([route(1)]);
    host.state.snowOverlays.value = false;
    await nextTick();
    expect(map.layout['yeti-winter-routes'].visibility).toBe('none');
    expect(Yetix.winterRouteLegend).toBeNull();
    expect(host.setAttributions).toHaveBeenLastCalledWith('yeti-winter-routes', []);
    expect(Yetix.winterRoutes).toEqual([]);
    click(map, host.handlers[0]);
    expect(fetchSpy).not.toHaveBeenCalled();
    // the choice of the user is kept: the layer comes back where it is offered
    host.state.snowOverlays.value = true;
    await nextTick();
    expect(map.layout['yeti-winter-routes'].visibility).toBe('visible');
  });
  it('clears the selection when it is removed with its map', () => {
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    const overlay = winterRoutesOverlay((text) => text);
    overlay.add(newMap() as never, anchors, fakeHost());
    Yetix.setWinterRoutes([route(1)]);
    overlay.remove();
    expect(Yetix.winterRoutes).toEqual([]);
  });
  it('closes the card another layer opened under the click that found the route', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => answer(route(1)));
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    click(undefined as never, host.handlers[0]);
    await flushPromises();
    expect(host.popup.close).toHaveBeenCalledOnce();
  });
  it('asks for the clicked ground point in the WMS window when the map is tilted', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => answer(route(1)));
    const map = newMap();
    map.pitch = 60;
    vi.spyOn(map, 'unproject').mockImplementation(([x, y]) => {
      const [lng, lat] = toLonLat([x * 100, y * (100 + 0.3 * y)]);
      return { lng, lat };
    });
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(map as never, anchors, host);
    click(map, host.handlers[0]);
    await flushPromises();
    const query = new URL(fetchSpy.mock.calls[0][0] as string).searchParams;
    const [width, height, i, j] = ['width', 'height', 'i', 'j'].map((key) => Number(query.get(key)));
    const [west, south, east, north] = query.get('bbox')!.split(',').map(Number);
    const pixelWidth = (east - west) / width;
    const pixelHeight = (north - south) / height;
    // The requested pixel contains the unprojected click (1000, 2120), not the window midpoint.
    expect(Math.abs(west + (i + 0.5) * pixelWidth - 1000)).toBeLessThan(pixelWidth / 2);
    expect(Math.abs(north - (j + 0.5) * pixelHeight - 2120)).toBeLessThan(pixelHeight / 2);
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([1]);
  });
  it('keeps the answer of the last click only, and survives a failing request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    const [handler] = host.handlers;
    let first!: (value: Response) => void;
    fetchSpy.mockImplementationOnce(() => new Promise<Response>((resolve) => (first = resolve)));
    click(undefined as never, handler);
    fetchSpy.mockImplementationOnce(() => answer(route(2)));
    click(undefined as never, handler);
    await flushPromises();
    first(routeResponse(route(1)));
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([2]);

    fetchSpy.mockRejectedValueOnce(new Error('network'));
    click(undefined as never, handler);
    await flushPromises();
    expect(warn).toHaveBeenCalled();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([2]);
  });
  it('keeps the selection if the WMS returns an HTTP error or a JSON exception', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    Yetix.setWinterRoutes([route(1)]);
    winterRoutesOverlay((text) => text).add(map as never, anchors, host);

    for (const response of [
      Response.json({ type: 'FeatureCollection', features: [] }, { status: 503 }),
      Response.json({ exceptions: [{ text: 'WMS error' }] }),
    ]) {
      fetchSpy.mockResolvedValueOnce(response);
      click(map, host.handlers[0]);
      await flushPromises();
      expect(Yetix.winterRoutes).toEqual([route(1)]);
    }
  });
  it('handles the failure of a click with shift while the click before it is still waiting', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    const [handler] = host.handlers;
    let first!: (value: Response) => void;
    fetchSpy.mockImplementationOnce(() => new Promise<Response>((resolve) => (first = resolve)));
    click(undefined as never, handler);
    fetchSpy.mockRejectedValueOnce(new Error('network'));
    click(undefined as never, handler, true);
    // the failure comes while the first answer is still waited for
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(unhandled).not.toHaveBeenCalled();
    first(routeResponse(route(1)));
    await flushPromises();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([1]);
    process.off('unhandledRejection', unhandled);
  });
  it('adds the route of a click with shift to that of the click before it, whichever answer comes first', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    const [handler] = host.handlers;
    const answers: ((value: Response) => void)[] = [];
    fetchSpy.mockImplementation(() => new Promise<Response>((resolve) => answers.push(resolve)));
    const reply = (n: number, id: number) => answers[n](routeResponse(route(id)));

    click(undefined as never, handler);
    click(undefined as never, handler, true);
    // the second answer first: it waits for the first
    reply(1, 2);
    await flushPromises();
    expect(Yetix.winterRoutes).toEqual([]);
    reply(0, 1);
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([1, 2]);

    // a click without shift drops the ones before it, with shift or not
    answers.length = 0;
    click(undefined as never, handler, true);
    click(undefined as never, handler);
    reply(1, 4);
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([4]);
    reply(0, 3);
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([4]);
  });
  it('does not make a click with shift wait for a click that a sheet opened since made void', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const host = fakeHost();
    const Yetix = useYetixStore();
    Yetix.setShowWinterRoute(true);
    winterRoutesOverlay((text) => text).add(newMap() as never, anchors, host);
    const [handler] = host.handlers;
    // never answered
    fetchSpy.mockImplementationOnce(() => new Promise<Response>(() => undefined));
    click(undefined as never, handler);
    // a document has the next click
    host.click();
    fetchSpy.mockImplementationOnce(() => answer(route(2)));
    click(undefined as never, handler, true);
    await flushPromises();
    expect(Yetix.winterRoutes.map((r) => r.properties.id)).toEqual([2]);
  });
  it('takes all it added away', () => {
    const map = newMap();
    const host = fakeHost();
    const overlay = winterRoutesOverlay((text) => text);
    overlay.add(map as never, anchors, host);
    overlay.remove();
    expect(map.style.layers.map((layer) => layer.id)).toEqual(['filter-outline', 'documents', 'points']);
    expect(host.handlers).toEqual([]);
  });
});

describe('featureInfoUrl', () => {
  it('asks for the pixel clicked, in EPSG:3857', () => {
    const url = new URL(
      featureInfoUrl({ west: 6, south: 45, east: 7, north: 46 }, { width: 800.4, height: 600 }, { x: 10.2, y: 20 })
    );
    const [west, south, east, north] = [...fromLonLat([6, 45]), ...fromLonLat([7, 46])];
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      request: 'GetFeatureInfo',
      query_layers: 'yeti:TRACERANDOHIVERNALEFUSION',
      bbox: [west, south, east, north].join(','),
      width: '800',
      height: '600',
      i: '10',
      j: '20',
      info_format: 'application/json',
    });
  });
});

describe('routeInDegrees', () => {
  it('converts the metres of the answer', () => {
    const [x, y] = fromLonLat([6, 45]);
    const converted = routeInDegrees(
      route(1, [
        [x, y],
        [x, y],
      ])
    );
    expect((converted.geometry as GeoJSON.LineString).coordinates[0][0]).toBeCloseTo(6);
  });
  it('converts a route that starts near the prime meridian, as any other', () => {
    // its first vertex is a few metres east of longitude 0
    const [x, y] = fromLonLat([0.0001, 45]);
    expect(Math.abs(x)).toBeLessThan(180);
    const converted = routeInDegrees(
      route(1, [
        [x, y],
        [x + 1000, y + 1000],
      ])
    );
    const [[lon, lat], [lon2]] = (converted.geometry as GeoJSON.LineString).coordinates;
    expect(lon).toBeCloseTo(0.0001, 6);
    expect(lat).toBeCloseTo(45, 4);
    expect(lon2).toBeCloseTo(0.0001 + 1000 / 111319.49, 4);
  });
  it('has the tiles asked in the bbox of the tile', () => {
    expect(tilesUrl).toContain('{bbox-epsg-3857}');
  });
});
