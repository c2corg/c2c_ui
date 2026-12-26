// What a click, a tap or the pointer do on the features of the CampTopo map (map-camptopo-features.ts), among all that
// else takes them on the map: the documents, the overlays of its owner, the protection areas, the ski routes
import { flushPromises } from '@vue/test-utils';
import type { FeatureCollection } from 'geojson';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import C2cMap from './C2cMap.vue';
import type { MapPointerHandler } from './map-extension';
import { type FakeMap, resetMocks, state } from './maplibre-mock';
import { mountMap as mount } from './test-utils';

import { useYetixStore } from '@/components/yeti/yetix';
import biodivSportsService from '@/js/apis/biodivsports-service';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import respecterCestProtegerService from '@/js/apis/respectercestproteger-service';
import config from '@/js/config';
import { fromLonLat } from '@/js/geo/projection';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));
vi.mock('@/js/apis/biodivsports-service', () => ({ default: { fetchData: vi.fn() } }));
vi.mock('@/js/apis/respectercestproteger-service', () => ({ default: { hasArea: vi.fn(), identify: vi.fn() } }));
vi.mock('@/js/icons', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/icons')>()),
  iconSvg: ({ iconName }: { iconName: string }) => `<svg data-icon="${iconName}" fill="currentColor"></svg>`,
}));

// a few of the layers of the published style, those that can be clicked with their filters and zooms
const drawn = (id: string, type: string, sourceLayer: string, more: Record<string, unknown> = {}) => ({
  id,
  type,
  source: 'planet',
  'source-layer': sourceLayer,
  ...more,
});
const style = {
  version: 8,
  glyphs: 'https://fonts.example/{fontstack}/{range}.pbf',
  sprite: 'https://sprites.example/camptopo',
  sources: {
    planet: { type: 'vector', tiles: ['https://serveur.cartes.app/zxy/planet/{z}/{x}/{y}.mlt'], encoding: 'mlt' },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#eee' } },
    drawn('track', 'line', 'transportation', { minzoom: 12 }),
    drawn('path', 'line', 'transportation', { minzoom: 12, filter: ['==', ['get', 'class'], 'path'] }),
    drawn('mountain-peak', 'symbol', 'mountain', { minzoom: 12, filter: ['==', ['get', 'class'], 'peak'] }),
    drawn('poi-hut', 'symbol', 'poi', { minzoom: 11 }),
  ],
};
const STYLE_URL = config.urls.campTopoStyle;
let styles = 0;

const geometry = { type: 'Point', coordinates: [0.01, 0.01] };
// what MapLibre finds under the pointer, on the hit layers
const feature = (layer: string, sourceLayer: string, id: number, properties: Record<string, unknown>) => ({
  layer: { id: `camptopo-hit:${layer}` },
  source: 'camptopo:planet',
  sourceLayer,
  id,
  properties,
  geometry: layer === 'mountain-peak' || layer.startsWith('poi') ? geometry : { type: 'LineString' },
});
const peak = feature('mountain-peak', 'mountain', 101, {
  class: 'peak',
  name: 'Aiguille',
  'name:fr': 'Aiguille (fr)',
  ele: 2589,
  nwr: 'n',
});
const hut = feature('poi-hut', 'poi', 102, { class: 'lodging', subclass: 'alpine_hut', name: 'Refuge', nwr: 'w' });
const path = feature('path', 'transportation', 201, { class: 'path', sac_scale: 'T2' });
const track = feature('track', 'transportation', 202, { class: 'track' });

const documentHit = {
  layer: { id: 'documents-icon' },
  geometry: { type: 'Point' },
  properties: { key: 'documents:r:1:point' },
};
const route = {
  document_id: 1,
  type: 'r',
  title: 'Route',
  geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6.8, 45.9]) }) },
};
const area = {
  layer: { id: 'protection-fill' },
  geometry: { type: 'Polygon' },
  properties: { biodivData: JSON.stringify({ title: 'Réserve', kind: 'nature-reserve' }) },
};

// the key of the line of a document, as drawn
const lineKey = (map: FakeMap) =>
  (map.data.documents as FeatureCollection).features.find((drawnFeature) => drawnFeature.geometry.type !== 'Point')!
    .properties!.key as string;

type Mounted = Awaited<ReturnType<typeof mountMap>>;
// CampTopo asked by the link of the page; what is under the pointer, by layer, in `under`
const mountMap = async (props: Record<string, unknown> = {}, path = '/?layer=camptopo') => {
  const mounted = await mount({ syncUrl: true, ...props }, C2cMap, path);
  await flushPromises();
  const map = state.maps.at(-1)!;
  const under: { layer: { id: string } }[] = [];
  vi.spyOn(map, 'queryRenderedFeatures').mockImplementation((_box, { layers }) => {
    map.queried.push(layers);
    return under.filter((hit) => layers.includes(hit.layer.id));
  });
  const set = (...hits: { layer: { id: string } }[]) => under.splice(0, under.length, ...hits);
  return { ...mounted, map, under: set };
};

const click = async (map: FakeMap, originalEvent: Record<string, unknown> = {}) => {
  map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent });
  await flushPromises();
};
const hover = async (map: FakeMap, originalEvent: Record<string, unknown> = { buttons: 0 }) => {
  map.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent });
  await flushPromises();
};
const escape = async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  await flushPromises();
};

const card = ({ wrapper }: Mounted) => wrapper.find('.camptopo-feature-sheet');
const title = (mounted: Mounted) => card(mounted).find('.document-sheet-title h2').text();
const states = (map: FakeMap) =>
  Object.fromEntries(
    Object.entries(map.featureStates['camptopo:planet'] ?? {}).filter(([, value]) => Object.keys(value).length)
  );
const addHandler = ({ wrapper }: Mounted, handler: MapPointerHandler) =>
  (wrapper.vm as unknown as { addPointerHandler: (h: MapPointerHandler) => () => void }).addPointerHandler(handler);

// a device with a mouse, or with a finger only
const realMatchMedia = window.matchMedia;
const mouse = (hasMouse: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: hasMouse && query.includes('hover'),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
};

const identify = () => vi.mocked(respecterCestProtegerService.identify);

beforeEach(() => {
  resetMocks();
  window.localStorage.clear();
  // the card of a point asks for the waypoint of the site there
  vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockResolvedValue({ data: { documents: [], total: 0 } } as never);
  config.urls.campTopoStyle = `${STYLE_URL}?features=${++styles}`;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (!String(url).includes('features=')) throw new Error('no network in tests');
    return { ok: true, json: async () => style } as Response;
  });
  vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
  vi.mocked(respecterCestProtegerService.hasArea).mockResolvedValue(false);
  identify()
    .mockReset()
    .mockResolvedValue({ data: { results: [] } } as never);
});
afterEach(() => {
  window.matchMedia = realMatchMedia;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('C2cMap, the features of CampTopo', () => {
  it('has invisible layers for them above the grey map and under the documents, gone with CampTopo', async () => {
    const { wrapper, map } = await mountMap();
    const ids = map.style.layers.map((layer) => layer.id);
    const hits = ids.filter((id) => id.startsWith('camptopo-hit:'));
    // lines under points
    expect(hits).toEqual([
      'camptopo-hit:path',
      'camptopo-hit:track',
      'camptopo-hit:poi-hut',
      'camptopo-hit:mountain-peak',
    ]);
    expect(ids.indexOf(hits[0])).toBeGreaterThan(ids.indexOf('grey-map'));
    expect(ids.indexOf(hits.at(-1)!)).toBeLessThan(ids.indexOf('documents-fill'));
    expect(map.getLayer('camptopo-hit:mountain-peak')).toMatchObject({
      source: 'camptopo:planet',
      'source-layer': 'mountain',
      minzoom: 12,
      filter: ['==', ['get', 'class'], 'peak'],
    });

    await wrapper
      .findAll('.ol-control-layer-switcher .layer-button')
      .find((button) => button.text() === 'OpenTopoMap')!
      .trigger('click');
    await flushPromises();
    expect(map.style.layers.filter((layer) => layer.id.startsWith('camptopo'))).toEqual([]);
    wrapper.unmount();
  });

  it('asks nothing of them on another base layer', async () => {
    const mounted = await mountMap({}, '/?layer=opentopomap');
    mouse(true);
    mounted.under(peak, path);
    await hover(mounted.map);
    await click(mounted.map);

    expect(card(mounted).exists()).toBe(false);
    expect(mounted.map.queried.flat().filter((id) => id.startsWith('camptopo'))).toEqual([]);
    mounted.wrapper.unmount();
  });

  it('opens the card of a peak clicked: its name in the language of the UI, what it is, its page', async () => {
    const mounted = await mountMap();
    mounted.under(peak);

    await click(mounted.map);

    expect(title(mounted)).toBe('Aiguille (fr)');
    expect(card(mounted).text()).toContain('Summit');
    expect(card(mounted).text()).toContain('2589 m');
    expect(card(mounted).find('a.button').attributes('href')).toBe('https://www.openstreetmap.org/node/101');
    // highlighted while its card is open
    expect(states(mounted.map)).toEqual({ 101: { selected: true } });

    await escape();
    expect(card(mounted).exists()).toBe(false);
    expect(states(mounted.map)).toEqual({});
    mounted.wrapper.unmount();
  });

  it('writes a name in another script as the map does, in English', async () => {
    const mounted = await mountMap();
    const kazbek = { ...peak, properties: { class: 'peak', name: 'Казбек', 'name:en': 'Kazbek' } };
    mounted.under(kazbek);

    await click(mounted.map);

    expect(title(mounted)).toBe('Kazbek');
    mounted.wrapper.unmount();
  });

  it('opens the card of a path, its name from the tiles of names', async () => {
    const mounted = await mountMap();
    mounted.map.sourceFeatures.transportation_name = [{ id: 201, properties: { name: 'Grand Balcon', nwr: 'w' } }];
    mounted.under(path);

    await click(mounted.map);

    expect(title(mounted)).toBe('Grand Balcon');
    expect(card(mounted).text()).toContain('Path');
    expect(card(mounted).text()).toContain('T2');
    expect(card(mounted).find('a.button').attributes('href')).toBe('https://www.openstreetmap.org/way/201');

    // one without a name: what it is, as title
    mounted.under(track);
    await click(mounted.map);
    expect(mounted.wrapper.findAll('.camptopo-feature-sheet')).toHaveLength(1);
    expect(title(mounted)).toBe('Track');
    expect(states(mounted.map)).toEqual({ 202: { selected: true } });

    // a click elsewhere
    mounted.under();
    await click(mounted.map);
    expect(card(mounted).exists()).toBe(false);
    expect(states(mounted.map)).toEqual({});
    mounted.wrapper.unmount();
  });

  it('gives a point without a name no name of a road under the same id', async () => {
    const mounted = await mountMap();
    mounted.map.sourceFeatures.transportation_name = [{ id: 101, properties: { name: 'Route forestière' } }];
    mounted.under({ ...peak, properties: { class: 'peak' } } as never);

    await click(mounted.map);

    expect(title(mounted)).toBe('Summit');
    mounted.wrapper.unmount();
  });

  it('takes a point before the line under it', async () => {
    const mounted = await mountMap();
    mounted.under(path, peak, hut);

    await click(mounted.map);

    expect(title(mounted)).toBe('Refuge');
    mounted.wrapper.unmount();
  });

  describe('with what else takes a click', () => {
    it('leaves a document its click, over a point or a line', async () => {
      const mounted = await mountMap({ documents: [route, { ...route, document_id: 2 }] });

      for (const hit of [peak, path]) {
        mounted.under(documentHit, hit);
        await click(mounted.map);

        expect(card(mounted).exists()).toBe(false);
        expect(mounted.wrapper.find('.map-document-sheet').text()).toContain('Route');
        await escape();
      }
      mounted.wrapper.unmount();
    });

    it('takes a click on the document of the page, which does nothing with it', async () => {
      const mounted = await mountMap({ documents: [route] });
      mounted.under(documentHit, peak);

      await click(mounted.map);

      expect(title(mounted)).toBe('Aiguille (fr)');
      mounted.wrapper.unmount();
    });

    it('leaves the only result of a map of results its click, as among others', async () => {
      // /map, zoomed in until one waypoint is left in view
      for (const overlayScope of ['map', 'list-route', 'itinevert', 'partner-outings']) {
        const mounted = await mountMap({ documents: [route], overlayScope });
        mounted.under(documentHit, peak);

        await click(mounted.map);

        expect(card(mounted).exists(), overlayScope).toBe(false);
        expect(mounted.wrapper.find('.map-document-sheet').text()).toContain('Route');
        await escape();
        mounted.wrapper.unmount();
      }
    });

    it('leaves the track of the outing of the page its tap over a line, not over a point', async () => {
      const outing = {
        document_id: 3,
        type: 'o',
        geometry: {
          geom_detail: JSON.stringify({
            type: 'LineString',
            coordinates: [fromLonLat([6.8, 45.9]), fromLonLat([6.81, 45.91])],
          }),
        },
      };
      const mounted = await mountMap({ documents: [outing], protectionAreasByDefault: true });
      const track = {
        layer: { id: 'documents-stroke' },
        geometry: { type: 'LineString' },
        properties: { key: lineKey(mounted.map) },
      } as never;
      mounted.under(track, path, area);

      await click(mounted.map);

      expect(mounted.wrapper.findAll('.map-document-sheet')).toHaveLength(0);

      // the summit at the end of the track
      mounted.under(track, peak);
      await click(mounted.map);

      expect(title(mounted)).toBe('Aiguille (fr)');
      mounted.wrapper.unmount();
    });

    it('leaves the icons, the point of the forecast and the diamonds of the bulletins their click', async () => {
      const mounted = await mountMap();
      mounted.under(peak);
      // those of the overlays of Yeti (icon-overlays.ts, meteo-overlay.ts, bulletins-overlay.ts)
      for (const priority of [40, 49, 50]) {
        const onClick = vi.fn(() => true);
        const remove = addHandler(mounted, { priority, onClick });

        await click(mounted.map);

        expect(onClick).toHaveBeenCalled();
        expect(card(mounted).exists()).toBe(false);
        remove();
      }
      mounted.wrapper.unmount();
    });

    it('takes a point and a line before the airspaces', async () => {
      const mounted = await mountMap();
      const onClick = vi.fn(() => true);
      // airspaces-overlay.ts
      addHandler(mounted, { priority: 110, onClick });

      for (const hit of [peak, path]) {
        mounted.under(hit);
        await click(mounted.map);
        expect(card(mounted).exists()).toBe(true);
      }
      expect(onClick).not.toHaveBeenCalled();
      mounted.under();
      await click(mounted.map);
      expect(onClick).toHaveBeenCalled();
      mounted.wrapper.unmount();
    });

    it('takes a point and a line before the protection areas, which keep the rest of their surface', async () => {
      const mounted = await mountMap({ protectionAreasByDefault: true });

      for (const [hit, name] of [
        [peak, 'Aiguille (fr)'],
        [path, 'Path'],
      ] as const) {
        mounted.under(area, hit);
        await click(mounted.map);
        expect(mounted.wrapper.findAll('.map-document-sheet')).toHaveLength(1);
        expect(title(mounted)).toBe(name);
        // nor is the Swiss federal map asked
        mounted.under(hit);
        await click(mounted.map);
      }
      expect(identify()).not.toHaveBeenCalled();

      mounted.under(area);
      await click(mounted.map);
      expect(card(mounted).exists()).toBe(false);
      expect(mounted.wrapper.find('.protection-sheet').text()).toContain('Réserve');

      // away from all, the Swiss federal map is asked as before
      mounted.under();
      await click(mounted.map);
      expect(identify()).toHaveBeenCalledTimes(1);
      mounted.wrapper.unmount();
    });

    it('tells no tooltip of an area where a click opens a feature of CampTopo', async () => {
      mouse(true);
      const mounted = await mountMap({ protectionAreasByDefault: true });
      const tooltip = () => mounted.wrapper.find('.protection-tooltip');

      mounted.under(area, path);
      await hover(mounted.map);
      await hover(mounted.map);
      expect(tooltip().isVisible()).toBe(false);

      mounted.under(area);
      await hover(mounted.map);
      expect(tooltip().isVisible()).toBe(true);
      mounted.wrapper.unmount();
    });

    it('lists the recent outings of a density only away from the features', async () => {
      const getTracks = vi.spyOn(c2c, 'getOutingsTracks').mockImplementation(((params: Record<string, unknown>) => {
        // too many tracks to draw them: the density
        if (!params.recent) return Promise.resolve({ data: { documents: [], truncated: true } });
        return new Promise(() => {});
      }) as never);
      vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
      const mounted = await mountMap();
      mounted.map.zoom = 15;
      await mounted.wrapper
        .findAll('.overlay-chip')
        .find((button) => button.text() === 'Outings')!
        .trigger('click');
      await flushPromises();
      const lookups = () => getTracks.mock.calls.filter(([params]) => (params as { recent?: number }).recent).length;

      for (const hit of [peak, path]) {
        mounted.under(hit);
        await click(mounted.map);
        expect(card(mounted).exists()).toBe(true);
      }
      expect(lookups()).toBe(0);

      mounted.under();
      await click(mounted.map);
      expect(lookups()).toBe(1);
      mounted.wrapper.unmount();
    });

    it('drops what is asked for a ski route when the user closes its card', async () => {
      const mounted = await mountMap();
      const { resetCount } =
        mounted.wrapper.emitted<[{ context: { resetCount: () => number } }]>('loaded')![0][0].context;
      mounted.under(peak);

      for (const close of [escape, () => card(mounted).find('.document-sheet-close').trigger('click')]) {
        await click(mounted.map);
        const asked = resetCount();
        await close();
        expect(card(mounted).exists()).toBe(false);
        expect(resetCount()).not.toBe(asked);
      }
      mounted.wrapper.unmount();
    });

    it('offers nothing under a handler that takes every click, as the point of the forecast', async () => {
      mouse(true);
      const mounted = await mountMap({ protectionAreasByDefault: true });
      let takes = true;
      addHandler(mounted, { priority: 49, takesAllClicks: () => takes, onClick: () => takes });

      mounted.under(path);
      await hover(mounted.map);
      expect(states(mounted.map)).toEqual({});
      expect(mounted.map.canvas.style.cursor).toBe('');
      // the areas, which have the click before it, keep theirs
      mounted.under(area, path);
      await click(mounted.map);
      expect(mounted.wrapper.find('.protection-sheet').text()).toContain('Réserve');

      takes = false;
      mounted.under(path);
      await click(mounted.map);
      expect(card(mounted).exists()).toBe(true);
      mounted.wrapper.unmount();
    });

    it('gives way to the ski routes selected, and leaves them a click with Shift', async () => {
      const mounted = await mountMap({ snowOverlays: true, skiRoutesSelectable: true });
      const yetix = useYetixStore();
      yetix.setShowWinterRoute(true, false);
      const routes = [{ type: 'Feature', geometry: null, properties: { id: 1, start: 'A', stop: 'B' } }] as never[];
      mounted.under(peak);
      await click(mounted.map);

      // the answer for the routes of that click, later
      yetix.setWinterRoutes(routes);
      await flushPromises();
      expect(card(mounted).exists()).toBe(false);
      expect(states(mounted.map)).toEqual({});

      await click(mounted.map, { shiftKey: true });
      expect(card(mounted).exists()).toBe(false);
      expect(yetix.winterRoutes).toHaveLength(1);

      await click(mounted.map);
      expect(card(mounted).exists()).toBe(true);
      expect(yetix.winterRoutes).toEqual([]);
      mounted.wrapper.unmount();
    });

    it('leaves the editor the map', async () => {
      mouse(true);
      const mounted = await mountMap({
        edit: { geometry: { point: null, lines: [] }, pointEditable: false, linesEditable: true, key: 'new' },
      });
      mounted.under(peak);

      await hover(mounted.map);
      await click(mounted.map);

      expect(card(mounted).exists()).toBe(false);
      expect(states(mounted.map)).toEqual({});
      mounted.wrapper.unmount();
    });
  });

  it('gives the place of the card of a point to the sheet of its waypoint, a ski route still to come', async () => {
    const mounted = await mountMap();
    const { resetCount } =
      mounted.wrapper.emitted<[{ context: { resetCount: () => number } }]>('loaded')![0][0].context;
    const [x, y] = fromLonLat(geometry.coordinates);
    let answer: (value: unknown) => void = () => {};
    vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockReturnValue(
      new Promise((resolve) => (answer = resolve)) as never
    );
    vi.spyOn(c2c.waypoint as DocumentService, 'get').mockReturnValue(new Promise(() => {}) as never);
    mounted.under(peak);
    await click(mounted.map);
    expect(card(mounted).exists()).toBe(true);
    const asked = resetCount();

    answer({
      data: {
        documents: [
          {
            document_id: 7,
            type: 'w',
            waypoint_type: 'summit',
            locales: [{ lang: 'fr', title: 'Aiguille' }],
            geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [x, y] }) },
          },
        ],
        total: 1,
      },
    });
    await flushPromises();

    expect(card(mounted).exists()).toBe(false);
    expect(mounted.wrapper.find('.map-document-sheet').exists()).toBe(true);
    // not a click: what is asked for a ski route under the same one is not dropped
    expect(resetCount()).toBe(asked);
    mounted.wrapper.unmount();
  });

  it('keeps the sheet a button of the card opens below a low map, the card gone by then', async () => {
    let resized: (width: number, height: number) => void = () => {};
    const observer = globalThis.ResizeObserver;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resized = (width, height) =>
            callback([{ contentRect: { width, height }, target: document.body } as never], this as never);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    const mounted = await mountMap();
    resized(390, 300);
    await flushPromises();
    mounted.under(peak);
    await click(mounted.map);
    // the click of such a button: the browser has redrawn the page by the time it gets to the document
    const button = document.body.appendChild(document.createElement('button'));
    button.addEventListener('click', () => button.remove());
    const sheet = () => mounted.wrapper.find('.document-sheet');
    button.click();
    await flushPromises();

    expect(sheet().exists()).toBe(true);
    // a click elsewhere in the page still closes it
    document.body.click();
    await flushPromises();
    expect(sheet().exists()).toBe(false);
    mounted.wrapper.unmount();
    vi.stubGlobal('ResizeObserver', observer);
  });

  it('waits for a second tap, which zooms, and keeps the links of the card off the click a phone sends', async () => {
    const mounted = await mountMap();
    mounted.under(peak);
    vi.useFakeTimers();
    try {
      await click(mounted.map, { pointerType: 'touch' });
      expect(card(mounted).exists()).toBe(false);
      await vi.advanceTimersByTimeAsync(250);
      expect(card(mounted).exists()).toBe(true);
      expect(card(mounted).classes()).toContain('is-opening');
      await vi.advanceTimersByTimeAsync(500);
      expect(card(mounted).classes()).not.toContain('is-opening');

      // a double tap
      await escape();
      await click(mounted.map, { pointerType: 'touch' });
      mounted.map.fire('dblclick');
      await vi.advanceTimersByTimeAsync(500);
      expect(card(mounted).exists()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    mounted.wrapper.unmount();
  });

  it('opens its cards in 3D too, but not on a marker, and closes them with CampTopo', async () => {
    const mounted = await mountMap({ show3d: true });
    await mounted.wrapper.find('.ol-control-3d button').trigger('click');
    await flushPromises();
    mounted.under(peak);

    await click(mounted.map);

    expect(title(mounted)).toBe('Aiguille (fr)');

    // a marker has its own click
    const marker = document.createElement('div');
    marker.className = 'map-3d-marker';
    await click(mounted.map, { target: marker });
    expect(card(mounted).exists()).toBe(false);

    await click(mounted.map);
    await mounted.wrapper
      .findAll('.ol-control-layer-switcher .layer-button')
      .find((button) => button.text() === 'Sentinel-2')!
      .trigger('click');
    await flushPromises();
    expect(card(mounted).exists()).toBe(false);
    expect(states(mounted.map)).toEqual({});
    mounted.wrapper.unmount();
  });

  describe('under the pointer', () => {
    const cursor = (map: FakeMap) => map.canvas.style.cursor;

    it('highlights a point or a line, with a pointing cursor', async () => {
      mouse(true);
      const mounted = await mountMap();

      mounted.under(peak, path);
      await hover(mounted.map);
      expect(cursor(mounted.map)).toBe('pointer');
      expect(states(mounted.map)).toEqual({ 101: { hover: true } });

      // from a point to a line, and back
      mounted.under(path);
      await hover(mounted.map);
      expect(cursor(mounted.map)).toBe('pointer');
      expect(states(mounted.map)).toEqual({ 201: { hover: true } });
      mounted.under(peak);
      await hover(mounted.map);
      expect(cursor(mounted.map)).toBe('pointer');
      expect(states(mounted.map)).toEqual({ 101: { hover: true } });

      mounted.under();
      await hover(mounted.map);
      expect(cursor(mounted.map)).toBe('');
      expect(states(mounted.map)).toEqual({});

      // the pointer gone from the map
      mounted.under(path);
      await hover(mounted.map);
      mounted.map.fire('mouseout');
      expect(cursor(mounted.map)).toBe('');
      expect(states(mounted.map)).toEqual({});
      mounted.wrapper.unmount();
    });

    it('leaves the documents and the icons of the overlays the pointer', async () => {
      mouse(true);
      const mounted = await mountMap({ documents: [route, { ...route, document_id: 2 }] });

      mounted.under(peak);
      await hover(mounted.map);
      mounted.under(documentHit, peak);
      await hover(mounted.map);
      expect(states(mounted.map)).toEqual({});
      expect(cursor(mounted.map)).toBe('');
      expect(mounted.wrapper.emitted('highlight-document')!.at(-1)).toEqual([route]);

      // on a point, the hover of the document goes
      mounted.under(peak);
      await hover(mounted.map);
      expect(mounted.wrapper.emitted('highlight-document')!.at(-1)).toEqual([null]);

      addHandler(mounted, { priority: 40, onHover: () => true });
      await hover(mounted.map);
      expect(states(mounted.map)).toEqual({});
      mounted.wrapper.unmount();
    });

    it('highlights under the document of the page what a click there opens', async () => {
      mouse(true);
      const mounted = await mountMap({ documents: [route] });

      for (const [hit, id] of [
        [peak, 101],
        [path, 201],
      ] as const) {
        mounted.under(documentHit, hit);
        await hover(mounted.map);
        expect(states(mounted.map)).toEqual({ [id]: { hover: true } });
        expect(cursor(mounted.map)).toBe('pointer');
      }
      mounted.wrapper.unmount();
    });

    it('does not draw the map again while the pointer stays on a feature', async () => {
      mouse(true);
      const mounted = await mountMap();
      const set = vi.spyOn(mounted.map, 'setFeatureState');
      mounted.under(path);

      await hover(mounted.map);
      await hover(mounted.map);

      expect(set).toHaveBeenCalledTimes(1);
      mounted.wrapper.unmount();
    });

    it('does nothing for a finger', async () => {
      mouse(false);
      const mounted = await mountMap();
      mounted.under(peak);

      await hover(mounted.map);

      expect(cursor(mounted.map)).toBe('');
      expect(states(mounted.map)).toEqual({});
      mounted.wrapper.unmount();
    });
  });
});
