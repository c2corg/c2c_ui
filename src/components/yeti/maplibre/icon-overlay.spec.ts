import { flushPromises } from '@vue/test-utils';
import type { FeatureCollection, Point } from 'geojson';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { avalancheAge, daysSince, iconOverlays } from './icon-overlays';
import { fakeHost } from './overlay-test-utils';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import c2c from '@/js/apis/c2c';
import http from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';
import * as toasts from '@/js/toast';

// no image to decode in jsdom: the icons are the ones the map is given
vi.mock('./icon-images', async (original) => ({
  ...(await original<typeof import('./icon-images')>()),
  addSvgImage: async (
    map: { hasImage(id: string): boolean; addImage(id: string, image: unknown): void },
    id: string
  ) => {
    if (!map.hasImage(id)) map.addImage(id, {});
  },
}));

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

const station = (name: string, lng: number, properties: Record<string, unknown> = {}) => ({
  type: 'Feature' as const,
  properties: { name, ...properties },
  geometry: { type: 'Point' as const, coordinates: [lng, 45.9] },
});
const collection = (...features: ReturnType<typeof station>[]): FeatureCollection<Point> => ({
  type: 'FeatureCollection',
  features,
});
const WEATHER_STATION = {
  id: 'meteofrance:06073005',
  name: 'ISOLA 2000',
  sensors: ['snow_depth'],
  latest: { snow_depth: { value: 52, time: '2026-12-24T03:00:00Z' } },
};
// the weather stations of the API answering (or failing)
const weatherStations = (...features: ReturnType<typeof station>[]) =>
  vi
    .spyOn(c2c, 'getWeatherStations')
    .mockImplementation(() => Promise.resolve(httpResponse({ data: collection(...features) })) as never);
const overlayNamed = (id: string) => {
  const overlay = iconOverlays((text) => text).find(
    (_, index) => ['yeti-data-avalanche', 'yeti-nivoses', 'yeti-romma', 'yeti-flowcapt', 'yeti-ffvl'][index] === id
  );
  return overlay!;
};

beforeEach(resetMocks);
afterEach(() => vi.restoreAllMocks());

describe('iconOverlay', () => {
  it('adds its layer over the documents, hidden, and its button among the overlays', () => {
    const map = newMap();
    const Yetix = useYetixStore();
    overlayNamed('yeti-nivoses').add(map as never, anchors, fakeHost());
    expect(map.style.layers.map((layer) => layer.id)).toEqual([
      'filter-outline',
      'documents',
      'yeti-nivoses',
      'yeti-nivoses-hover',
      'points',
    ]);
    expect(map.layout['yeti-nivoses'].visibility).toBe('none');
    expect(Yetix.overlaysLayersSelector[4]).toMatchObject({ title: 'Weather stations', checked: false, small: true });
  });
  it('is neither drawn nor asked for on a map that does not offer it, the choice kept', async () => {
    const get = weatherStations(station('Col', 6.5));
    const map = newMap();
    const host = fakeHost();
    host.state.snowOverlays.value = false;
    const Yetix = useYetixStore();
    Yetix.setShowNivoses(true);
    overlayNamed('yeti-nivoses').add(map as never, anchors, host);
    await flushPromises();
    expect(map.layout['yeti-nivoses'].visibility).toBe('none');
    expect(get).not.toHaveBeenCalled();
    expect(Yetix.showNivoses).toBe(true);

    host.state.snowOverlays.value = true;
    await flushPromises();
    expect(map.layout['yeti-nivoses'].visibility).toBe('visible');
    expect(get).toHaveBeenCalledOnce();
  });
  it('asks for its data when it is first shown only, and gives them to the store and the map, each with its icon', async () => {
    const get = weatherStations(station('Col', 6.5));
    const map = newMap();
    const Yetix = useYetixStore();
    overlayNamed('yeti-nivoses').add(map as never, anchors, fakeHost());
    await flushPromises();
    expect(get).not.toHaveBeenCalled();

    Yetix.setShowNivoses(true);
    await flushPromises();
    Yetix.setShowNivoses(false);
    Yetix.setShowNivoses(true);
    await flushPromises();

    expect(get).toHaveBeenCalledOnce();
    expect(Yetix.nivoses).toEqual([{ name: 'Col' }]);
    expect((map.data['yeti-nivoses'] as FeatureCollection).features[0].properties).toMatchObject({
      icon: 'yeti-nivoses-default',
    });
    expect(map.hasImage('yeti-nivoses-default')).toBe(true);
    expect(map.layout['yeti-nivoses'].visibility).toBe('visible');
  });
  it('asks the API of c2c for all the weather stations, smaller zoomed out', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(collection())));
    const map = newMap();
    const Yetix = useYetixStore();
    overlayNamed('yeti-nivoses').add(map as never, anchors, fakeHost());
    Yetix.setShowNivoses(true);
    await flushPromises();

    expect(fetchSpy.mock.calls.map(([url]) => String(url))).toEqual([expect.stringMatching(/\/weather-stations$/)]);
    const layer = map.getLayer('yeti-nivoses') as { layout?: Record<string, unknown> };
    expect(layer.layout?.['icon-size']).toEqual(['interpolate', ['linear'], ['zoom'], 6, 0.55, 10, 1]);
  });
  it('opens the card of a weather station with what the list said of it, which the map does not keep', async () => {
    weatherStations({ ...station('ISOLA 2000', 7.15), properties: WEATHER_STATION });
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    overlayNamed('yeti-nivoses').add(map as never, anchors, host);
    Yetix.setShowNivoses(true);
    await flushPromises();
    // as a queried feature of MapLibre: its objects written as text
    const hit = {
      id: 0,
      properties: { ...WEATHER_STATION, latest: JSON.stringify(WEATHER_STATION.latest) },
      geometry: { type: 'Point', coordinates: [7.15, 44.18] },
    };
    host.handlers[0].onClick!({} as never, [hit] as never);

    expect(host.sheet.card!.props).toEqual({
      stationId: 'meteofrance:06073005',
      name: 'ISOLA 2000',
      station: WEATHER_STATION,
      icon: expect.stringMatching(/^data:image\/svg/),
    });
  });
  it('lets the user choose among the weather stations under a click, the one heard of last first', async () => {
    const observer = {
      ...WEATHER_STATION,
      id: 'meteofrance:06073400',
      name: 'ISOLA_NIVO',
      last_observation: '2026-12-23T07:00:00Z',
    };
    const automatic = { ...WEATHER_STATION, last_observation: '2026-12-24T03:00:00Z' };
    weatherStations(
      { ...station('ISOLA_NIVO', 7.15), properties: observer },
      { ...station('ISOLA 2000', 7.15), properties: automatic }
    );
    const map = newMap();
    const host = fakeHost();
    overlayNamed('yeti-nivoses').add(map as never, anchors, host);
    useYetixStore().setShowNivoses(true);
    await flushPromises();
    const hit = (id: number, properties: Record<string, unknown>) => ({ id, properties });
    // the second one twice, as the map may give it
    host.handlers[0].onClick!({} as never, [hit(0, observer), hit(1, automatic), hit(1, automatic)] as never);

    expect(host.sheet.card!.props).toMatchObject({
      stationId: 'meteofrance:06073005',
      name: 'ISOLA 2000',
      choices: [
        { stationId: 'meteofrance:06073005', name: 'ISOLA 2000', station: automatic },
        { stationId: 'meteofrance:06073400', name: 'ISOLA_NIVO', station: observer },
      ],
    });
  });
  it('says the weather stations are unavailable when the API has none yet', async () => {
    const get = weatherStations();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const notify = vi.spyOn(toasts, 'notify').mockImplementation(() => {});
    const map = newMap();
    const Yetix = useYetixStore();
    overlayNamed('yeti-nivoses').add(map as never, anchors, fakeHost());
    Yetix.setShowNivoses(true);
    await flushPromises();

    expect(notify).toHaveBeenCalledWith('The weather stations are not available for now.', 'is-warning');
    Yetix.setShowNivoses(false);
    await nextTick();
    Yetix.setShowNivoses(true);
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(2);
  });
  it('says the weather stations are unavailable when the API fails, and asks again when shown again', async () => {
    const get = vi.spyOn(c2c, 'getWeatherStations').mockImplementation(() => Promise.reject(new Error('404')) as never);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const notify = vi.spyOn(toasts, 'notify').mockImplementation(() => {});
    const map = newMap();
    const Yetix = useYetixStore();
    overlayNamed('yeti-nivoses').add(map as never, anchors, fakeHost());
    Yetix.setShowNivoses(true);
    await flushPromises();

    expect(notify).toHaveBeenCalledWith('The weather stations are not available for now.', 'is-warning');
    Yetix.setShowNivoses(false);
    await nextTick();
    Yetix.setShowNivoses(true);
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(2);
  });
  it('opens the card of the icon clicked, closes it on a click elsewhere, and ignores the clicks while hidden', async () => {
    vi.spyOn(http, 'get').mockResolvedValue(httpResponse({ data: collection(station('Col', 6.5)) }));
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    overlayNamed('yeti-romma').add(map as never, anchors, host);
    const [handler] = host.handlers;
    expect(handler).toMatchObject({ priority: 42, layers: ['yeti-romma'] });
    const hit = {
      id: 0,
      properties: { name: 'Col', url: 'romma.fr' },
      geometry: { type: 'Point', coordinates: [6.5, 45.9] },
    };
    const click = (hits: unknown[]) => handler.onClick!({} as never, hits as never);

    expect(click([hit])).toBe(false);
    expect(host.sheet.open).not.toHaveBeenCalled();

    Yetix.setShowRomma(true);
    await flushPromises();
    expect(click([hit])).toBe(true);
    expect(host.sheet.open).toHaveBeenCalledWith(
      expect.anything(),
      // with the icon of the map
      { kind: 'romma', properties: hit.properties, icon: expect.stringMatching(/^data:image\/svg/), title: 'Col' },
      expect.anything(),
      { owner: expect.any(Symbol) }
    );

    expect(click([])).toBe(false);
    expect(host.sheet.card).toBeNull();
  });
  it('closes its card when it is hidden', async () => {
    vi.spyOn(http, 'get').mockResolvedValue(httpResponse({ data: collection() }));
    const host = fakeHost();
    const Yetix = useYetixStore();
    overlayNamed('yeti-ffvl').add(newMap() as never, anchors, host);
    Yetix.setShowFfvl(true);
    await flushPromises();
    host.handlers[0].onClick!(
      {} as never,
      [{ id: 0, properties: { name: 'Beacon' }, geometry: { type: 'Point', coordinates: [6, 45] } }] as never
    );
    Yetix.setShowFfvl(false);
    await nextTick();
    expect(host.sheet.card).toBeNull();
  });
  it('does not close the card of another overlay when it is hidden', async () => {
    vi.spyOn(http, 'get').mockResolvedValue(httpResponse({ data: collection() }));
    const host = fakeHost();
    const Yetix = useYetixStore();
    overlayNamed('yeti-ffvl').add(newMap() as never, anchors, host);
    Yetix.setShowFfvl(true);
    await flushPromises();
    host.handlers[0].onClick!(
      {} as never,
      [{ id: 0, properties: { name: 'Beacon' }, geometry: { type: 'Point', coordinates: [6, 45] } }] as never
    );
    // another overlay took the sheet since
    const other = Symbol('other');
    host.sheet.open({}, {}, undefined, { owner: other });
    Yetix.setShowFfvl(false);
    await nextTick();
    expect(host.sheet.isOpen(other)).toBe(true);
  });
  it('raises the icon under the pointer, with the pointer cursor, and takes the hover from the layers under it', async () => {
    vi.spyOn(http, 'get').mockResolvedValue(httpResponse({ data: collection() }));
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    overlayNamed('yeti-flowcapt').add(map as never, anchors, host);
    Yetix.setShowFlowcapt(true);
    await flushPromises();
    const hover = (hits: unknown[]) => host.handlers[0].onHover!({} as never, hits as never);

    expect(hover([{ id: 3, properties: {}, geometry: { type: 'Point', coordinates: [6, 45] } }])).toBe(true);
    expect(map.filters['yeti-flowcapt-hover']).toEqual(['==', ['id'], 3]);
    expect(map.canvas.style.cursor).toBe('pointer');

    expect(hover([])).toBe(false);
    expect(map.filters['yeti-flowcapt-hover']).toEqual(['==', ['id'], -1]);
    expect(map.canvas.style.cursor).toBe('');
  });
  it('takes its layer, its handler and its card away', async () => {
    const map = newMap();
    const host = fakeHost();
    const overlay = overlayNamed('yeti-nivoses');
    overlay.add(map as never, anchors, host);
    overlay.remove();
    expect(map.style.layers.map((layer) => layer.id)).toEqual(['filter-outline', 'documents', 'points']);
    expect(host.handlers).toEqual([]);
  });
});

describe('the avalanches of Data-Avalanche', () => {
  const now = new Date(2026, 0, 20, 15, 30);

  it('counts the days from the date of the avalanche to today, whatever the hour', () => {
    expect(daysSince('2026-01-20', now)).toBe(0);
    expect(daysSince('2026-01-15', now)).toBe(5);
  });
  it('is recent for five days, of the season for 190, then expired', () => {
    expect(avalancheAge('2026-01-16', now)).toBe('recent');
    expect(avalancheAge('2026-01-15', now)).toBe('season');
    expect(avalancheAge('2025-07-15', now)).toBe('season');
    expect(avalancheAge('2025-07-14', now)).toBe('expired');
  });
  it('draws each avalanche with the icon of its age, and the expired ones only when all the history is asked for', async () => {
    const recent = new Date().toISOString().slice(0, 10);
    vi.spyOn(http, 'get').mockResolvedValue(
      httpResponse({ data: collection(station('A', 6, { date: recent }), station('B', 7, { date: '2001-01-01' })) })
    );
    const map = newMap();
    const Yetix = useYetixStore();
    overlayNamed('yeti-data-avalanche').add(map as never, anchors, fakeHost());
    Yetix.setShowDataAvalanche(true);
    await flushPromises();

    const icons = (map.data['yeti-data-avalanche'] as FeatureCollection).features.map(
      (feature) => feature.properties!.icon
    );
    expect(icons).toEqual(['yeti-data-avalanche-recent', 'yeti-data-avalanche-expired']);
    expect(map.filters['yeti-data-avalanche']).toEqual(['!=', ['get', 'icon'], 'yeti-data-avalanche-expired']);

    Yetix.setDataAvalancheAll(true);
    await nextTick();
    expect(map.filters['yeti-data-avalanche']).toBeNull();
  });
});
