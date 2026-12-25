// The CampTopo base layer: its vector style (map-camptopo.ts) on the map, its settings and its relief
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import C2cMap from './C2cMap.vue';
import { baseLayers } from './map-layers';
import { releaseSprites, resetMocks, state } from './maplibre-mock';
import { mountMap as mount } from './test-utils';

import config from '@/js/config';
import { fromLonLat } from '@/js/geo/projection';
import { useOfflineStore } from '@/stores/offline';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));

const source = 'planet';
const name = ['case', ['!=', ['get', 'name:en'], null], ['get', 'name'], ['get', 'name:en']];
const summer = { 'c2c:season': 'summer' };
const routes = (id: string, group: string) => ({
  id,
  type: 'line',
  source,
  'source-layer': 'route',
  metadata: { 'c2c:group': group },
  layout: { visibility: 'none' },
});
// a few layers of the published style, in its order
const style = {
  version: 8,
  glyphs: 'https://fonts.example/{fontstack}/{range}.pbf',
  sprite: 'https://sprites.example/camptopo',
  sources: {
    planet: { type: 'vector', tiles: ['https://serveur.cartes.app/zxy/planet/{z}/{x}/{y}.mlt'], encoding: 'mlt' },
    'c2c-anchors': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#eee' } },
    { id: 'landcover-rock', type: 'fill', source, 'source-layer': 'landcover', metadata: summer },
    { id: 'c2c-relief', type: 'symbol', source: 'c2c-anchors' },
    { id: 'water-lake', type: 'fill', source, 'source-layer': 'water' },
    {
      id: 'track',
      type: 'line',
      source,
      'source-layer': 'transportation',
      metadata: summer,
      paint: { 'line-color': '#7d5f3d', 'line-gap-width': 2, 'line-dasharray': [6, 2] },
    },
    { id: 'path-casing', type: 'line', source, 'source-layer': 'transportation', metadata: summer },
    routes('route-hiking', 'hiking'),
    routes('route-mtb', 'mtb'),
    routes('route-ski', 'ski'),
    { id: 'label-path-sac', type: 'symbol', source, 'source-layer': 'transportation' },
    { id: 'label-peak', type: 'symbol', source, 'source-layer': 'mountain_peak', layout: { 'text-field': name } },
  ],
};
const LAYERS = style.layers.map((layer) => `camptopo:${layer.id}`);
const STYLE_URL = config.urls.campTopoStyle;

// a response read at once: the body of a real one takes a few turns of the event loop
const json = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
let styles = 0;
const styleFetched = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(style));
// the style comes when the spec says
const styleHeld = () => {
  let release = () => {};
  const response = new Promise<Response>((resolve) => (release = () => resolve(json(style))));
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(() => response);
  return { fetch, release };
};

const route = {
  document_id: 1,
  type: 'r',
  geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6.8, 45.9]) }) },
};

const mountMap = async (props: Record<string, unknown> = {}, path = '/') => {
  // as /map, which reads its link
  const mounted = await mount({ syncUrl: true, ...props }, C2cMap, path);
  await flushPromises();
  return { ...mounted, map: state.maps[state.maps.length - 1]! };
};
type Mounted = Awaited<ReturnType<typeof mountMap>>;

const choose = async (wrapper: Mounted['wrapper'], title: string) => {
  await wrapper
    .findAll('.ol-control-layer-switcher .layer-button')
    .find((button) => button.text() === title)!
    .trigger('click');
  await flushPromises();
};
const chooseMode = async (wrapper: Mounted['wrapper'], title: string) => {
  await wrapper
    .findAll('.camptopo-modes label')
    .find((label) => label.text() === title)!
    .find('input')
    .setValue();
  await flushPromises();
};
const ids = (map: Mounted['map']) => map.style.layers.map((layer) => layer.id);
const campTopoIds = (map: Mounted['map']) => ids(map).filter((id) => id.startsWith('camptopo:'));
const campTopoSources = (map: Mounted['map']) =>
  Object.keys(map.style.sources).filter((id) => id.startsWith('camptopo:'));
const layer = (map: Mounted['map'], id: string) =>
  map.getLayer(`camptopo:${id}`) as unknown as { layout: Record<string, unknown>; paint: Record<string, unknown> };
// a property as the map draws it: as added, then as changed
const layout = (map: Mounted['map'], id: string, property: string) => {
  const changed = map.layout[`camptopo:${id}`] ?? {};
  return property in changed ? changed[property] : layer(map, id).layout[property];
};
const paint = (map: Mounted['map'], id: string, property: string) => {
  const changed = map.paint[`camptopo:${id}`] ?? {};
  return property in changed ? changed[property] : layer(map, id).paint[property];
};
// the icons of the setting are always there: muted, none chosen, while another map is shown
const expectSettingMuted = (wrapper: Mounted['wrapper']) => {
  expect(wrapper.find('.camptopo-tile--selected').exists()).toBe(false);
  expect(wrapper.find('.camptopo-modes input:checked').exists()).toBe(false);
};
const expectSettingShown = (wrapper: Mounted['wrapper']) => {
  expect(wrapper.find('.camptopo-tile--selected').exists()).toBe(true);
  expect(wrapper.find('.camptopo-modes input:checked').exists()).toBe(true);
};
const selectedBase = (wrapper: Mounted['wrapper']) =>
  wrapper
    .find('.ol-control-layer-switcher .layer-group')
    .find(':scope > .selected, :scope > .camptopo-tile > .selected')
    .text();
const stored = (name = 'settings') => JSON.parse(window.localStorage.getItem('DocumentMap.preferences') ?? '{}')[name];

beforeEach(() => {
  resetMocks();
  window.localStorage.clear();
  // a style fetched is kept (map-3d-vector.ts): each spec has its own
  config.urls.campTopoStyle = `${STYLE_URL}?spec=${++styles}`;
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('C2cMap, CampTopo', () => {
  it('draws the whole style under its prefix, from a link', async () => {
    const fetch = styleFetched();
    const { wrapper, map, router } = await mountMap({}, '/?layer=camptopo');

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([config.urls.campTopoStyle]);
    expect(campTopoIds(map)).toEqual(LAYERS);
    expect(ids(map).indexOf('camptopo:route-ski')).toBeLessThan(ids(map).indexOf('grey-map'));
    expect(map.getLayer('camptopo:c2c-relief')).toMatchObject({ source: 'camptopo:c2c-anchors' });
    expect(campTopoSources(map)).toEqual(['camptopo:planet', 'camptopo:c2c-anchors']);
    expect(map.glyphs).toBe(style.glyphs);
    expect([...map.sprites]).toEqual([['default', style.sprite]]);
    expect(map.layout.OpenTopoMap!.visibility).toBe('none');
    expect(selectedBase(wrapper)).toBe('CampTopo');
    expect(router.currentRoute.value.query.layer).toBe('camptopo');
    expectSettingShown(wrapper);
    wrapper.unmount();
  });

  it('puts its names over the lines and the markers, the other layers staying in their order', async () => {
    styleFetched();
    const { wrapper, map } = await mountMap();
    const before = ids(map);
    await choose(wrapper, 'CampTopo');

    const stack = ids(map);
    const name = stack.indexOf('camptopo:label-peak');
    expect(name).toBe(stack.indexOf('names-ceiling') - 1);
    expect(name).toBeGreaterThan(stack.indexOf('highlighted-stroke'));
    expect(name).toBeGreaterThan(stack.indexOf('documents-3d'));
    // a symbol layer with no text is no name
    expect(stack.indexOf('camptopo:label-path-sac')).toBeLessThan(stack.indexOf('grey-map'));
    // the others, but the relief which goes inside the style, as before
    const relief = ['grey-map', 'shading', 'Expert slopes', 'IGN Slopes', 'SwissTopo Slopes'];
    const others = (list: string[]) => list.filter((id) => !id.startsWith('camptopo') && !relief.includes(id));
    expect(others(stack)).toEqual(others(before));

    // still set as the other layers of the style: the language, the settings
    await chooseMode(wrapper, 'skitouring');
    expect(ids(map).indexOf('camptopo:label-peak')).toBe(ids(map).indexOf('names-ceiling') - 1);
    wrapper.unmount();
  });

  const DIAMONDS = 'yeti-bulletins-diamonds';
  const loaded = (map: Mounted['map']) => vi.waitFor(() => expect(map.getLayer(DIAMONDS)).toBeDefined());
  const overNames = (map: Mounted['map']) => ids(map).indexOf(DIAMONDS) > ids(map).indexOf('camptopo:label-peak');

  it('has the danger ratings over its names, and back in their place on another map', async () => {
    styleFetched();
    const { wrapper, map } = await mountMap({ snowOverlays: true });
    await loaded(map);
    const before = ids(map);
    expect(before.indexOf(DIAMONDS)).toBeLessThan(before.indexOf('waypoints-circle'));

    await choose(wrapper, 'CampTopo');
    expect(overNames(map)).toBe(true);

    await choose(wrapper, 'OpenTopoMap');
    expect(ids(map)).toEqual(before);
    wrapper.unmount();
  });

  it('has the danger ratings over its names when they come after it', async () => {
    styleFetched();
    const { wrapper, map } = await mountMap({}, '/?layer=camptopo');
    expect(map.getLayer(DIAMONDS)).toBeUndefined();

    await wrapper.setProps({ snowOverlays: true });
    await loaded(map);
    await flushPromises();
    expect(overNames(map)).toBe(true);

    await choose(wrapper, 'OpenTopoMap');
    expect(ids(map).indexOf(DIAMONDS)).toBeLessThan(ids(map).indexOf('waypoints-circle'));
    wrapper.unmount();
  });

  it('is chosen with its setting by one click on an icon, another map shown', async () => {
    styleFetched();
    const { wrapper, map, router } = await mountMap();
    expectSettingMuted(wrapper);

    await chooseMode(wrapper, 'hiking');
    expectSettingShown(wrapper);
    expect(selectedBase(wrapper)).toBe('CampTopo');
    expect(layer(map, 'route-hiking').layout.visibility).toBe('visible');
    expect(router.currentRoute.value.query.layer).toBe('camptopo-hike');
    wrapper.unmount();
  });

  it('is chosen and left from the panel, the map left as it was', async () => {
    styleFetched();
    const { wrapper, map, router } = await mountMap();
    const before = ids(map);
    expectSettingMuted(wrapper);

    await choose(wrapper, 'CampTopo');
    expect(campTopoIds(map)).toEqual(LAYERS);
    expect(router.currentRoute.value.query.layer).toBe('camptopo');

    await choose(wrapper, 'OpenTopoMap');
    expect(ids(map)).toEqual(before);
    expect(campTopoSources(map)).toEqual([]);
    expect(map.sprites.size).toBe(0);
    expect(map.layout.OpenTopoMap!.visibility).toBe('visible');
    expectSettingMuted(wrapper);
    wrapper.unmount();
  });

  it('is drawn once after a fast CampTopo, OpenTopoMap, CampTopo while its style is fetched', async () => {
    const { fetch, release } = styleHeld();
    const { wrapper, map } = await mountMap();

    await choose(wrapper, 'CampTopo');
    await choose(wrapper, 'OpenTopoMap');
    await choose(wrapper, 'CampTopo');
    release();
    await flushPromises();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(campTopoIds(map)).toEqual(LAYERS);
    wrapper.unmount();
  });

  it('waits for the sprite of the map removed before adding that of the next one', async () => {
    styleFetched();
    state.holdSprites = true;
    const { wrapper, map } = await mountMap({}, '/?layer=camptopo');

    await choose(wrapper, 'OpenTopoMap');
    expect(map.sprites.size).toBe(0);
    await choose(wrapper, 'CampTopo');
    // the first one still loads: it would come under the id of the new one
    expect(map.sprites.size).toBe(0);
    expect(campTopoIds(map)).toEqual([]);

    releaseSprites();
    await flushPromises();
    expect([...map.sprites.keys()]).toEqual(['default']);
    expect(campTopoIds(map)).toEqual(LAYERS);
    wrapper.unmount();
  });

  it('leaves the raster map shown before until it is there, with its credit', async () => {
    const { release } = styleHeld();
    const { wrapper, map } = await mountMap();
    const esri = baseLayers[1]!.title;

    await choose(wrapper, 'ESRI World Imagery');
    await choose(wrapper, 'CampTopo');
    expect(map.layout[esri]!.visibility).toBe('visible');
    expect(map.layout.OpenTopoMap!.visibility).toBe('none');
    expect(wrapper.find('.ol-attribution').text()).toContain('Esri');

    release();
    await flushPromises();
    expect(campTopoIds(map)).toEqual(LAYERS);
    expect(map.layout[esri]!.visibility).toBe('none');
    expect(wrapper.find('.ol-attribution').text()).not.toContain('Esri');
    wrapper.unmount();
  });

  it('shows OpenTopoMap while the style of a link is fetched', async () => {
    const { release } = styleHeld();
    const { wrapper, map } = await mountMap({}, '/?layer=camptopo');

    expect(map.layout.OpenTopoMap!.visibility).toBe('visible');
    release();
    await flushPromises();
    expect(map.layout.OpenTopoMap!.visibility).toBe('none');
    wrapper.unmount();
  });

  it('is drawn without a sprite which does not come', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      styleFetched();
      state.holdSprites = true;
      const { wrapper, map } = await mountMap({}, '/?layer=camptopo');
      expect(campTopoIds(map)).toEqual([]);

      await vi.advanceTimersByTimeAsync(10000);
      await flushPromises();
      expect(campTopoIds(map)).toEqual(LAYERS);
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('adds nothing when the map is left while its style is fetched', async () => {
    const { release } = styleHeld();
    const warn = vi.spyOn(console, 'warn');
    const { wrapper, map } = await mountMap({}, '/?layer=camptopo');
    const added = vi.spyOn(map, 'addLayer');

    wrapper.unmount();
    release();
    await flushPromises();

    expect(added).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives way to the map of the 3D view, and comes back with 2D', async () => {
    const swiss = {
      version: 8,
      sprite: [{ id: 'default', url: 'https://swiss.example/sprite' }],
      sources: { 'base_v1.0.0': { type: 'vector', url: 'https://swiss.example/base.json' } },
      layers: [{ id: 'water', type: 'fill', source: 'base_v1.0.0', 'source-layer': 'water' }],
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      json(String(url).startsWith(STYLE_URL!) ? style : swiss)
    );
    // in Switzerland: 3D keeps a national map of the same category, else chooses by the country
    const { wrapper, map } = await mountMap(
      { documents: [{ ...route, areas: [{ document_id: 14067 }] }], show3d: true },
      '/?layer=camptopo'
    );

    const toggle3d = async () => {
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
    };
    const expectCampTopo = () => {
      expect(campTopoIds(map)).toEqual(LAYERS);
      expect(ids(map).filter((id) => id.startsWith('vector-'))).toEqual([]);
      expect([...map.sprites]).toEqual([['default', style.sprite]]);
    };

    await toggle3d();
    await choose(wrapper, 'SwissTopo');
    expect(campTopoIds(map)).toEqual([]);
    expect(campTopoSources(map)).toEqual([]);
    expect(ids(map)).toContain('vector-water');
    expect([...map.sprites]).toEqual([['default', 'https://swiss.example/sprite']]);
    expectSettingMuted(wrapper);

    // the layer chosen in 3D stays in 2D
    await toggle3d();
    expect(map.sprites.size).toBe(0);
    await choose(wrapper, 'CampTopo');
    expectCampTopo();

    // 3D choosing its layer by itself keeps CampTopo and its settings, over the world layer, which is not credited
    await toggle3d();
    expectCampTopo();
    expect(selectedBase(wrapper)).toBe('CampTopo');
    expectSettingShown(wrapper);
    expect(map.layout.world!.visibility).toBe('none');
    expect(wrapper.find('.ol-attribution').text()).toContain('Cartes.app');
    expect(wrapper.find('.ol-attribution').text()).not.toContain('Sentinel-2');
    await chooseMode(wrapper, 'mountain_biking');
    expect(layout(map, 'route-mtb', 'visibility')).toBe('visible');

    await choose(wrapper, 'Sentinel-2');
    expect(campTopoIds(map)).toEqual([]);
    expect(map.layout.world!.visibility).toBe('visible');
    expect(wrapper.find('.ol-attribution').text()).toContain('Sentinel-2');
    await choose(wrapper, 'CampTopo');
    await toggle3d();
    expectCampTopo();
    wrapper.unmount();
  });

  it('shows OpenTopoMap when its style does not come, the link unchanged, and tries again', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in tests'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { wrapper, map, router } = await mountMap({}, '/?layer=camptopo-ski');

    expect(map.layout.OpenTopoMap!.visibility).toBe('visible');
    expect(selectedBase(wrapper)).toBe('OpenTopoMap');
    expect(router.currentRoute.value.query.layer).toBe('camptopo-ski');

    // on the next choice
    await choose(wrapper, 'CampTopo');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(selectedBase(wrapper)).toBe('OpenTopoMap');

    // and when the network comes back
    fetch.mockImplementation(async () => json(style));
    const offline = useOfflineStore();
    offline.online = false;
    await flushPromises();
    offline.online = true;
    await flushPromises();
    expect(campTopoIds(map)).toEqual(LAYERS);
    expect(selectedBase(wrapper)).toBe('CampTopo');
    expect(map.layout.OpenTopoMap!.visibility).toBe('none');
    wrapper.unmount();
  });

  it('stays without a network, over the downloaded OpenTopoMap, seen where it has no tile', async () => {
    styleFetched();
    const { wrapper, map } = await mountMap({ documents: [route] }, '/?layer=camptopo');
    const offline = useOfflineStore();
    offline.savedDocs = [
      {
        type: 'route',
        id: 1,
        lang: 'fr',
        data: {},
        title: 'Arête',
        folderId: null,
        mode: 'offline',
        savedAt: 0,
        downloadedAt: Date.now(),
        assets: { done: true, failed: 0, layers: { OpenTopoMap: 15 } },
      },
    ];
    offline.online = false;
    await flushPromises();

    expect(campTopoIds(map)).toEqual(LAYERS);
    expect(map.layout.OpenTopoMap!.visibility).toBe('visible');
    expect(map.layout['camptopo:background']!.visibility).toBe('none');

    offline.online = true;
    await flushPromises();
    // the tiles that failed, asked again
    expect(map.reloaded).toContain('camptopo:planet');
    expect(map.layout['camptopo:background']!.visibility).toBe('visible');
    expect(map.layout.OpenTopoMap!.visibility).toBe('none');
    wrapper.unmount();
  });

  it('shows the routes of its setting, in winter without what the snow hides, and undoes it', async () => {
    styleFetched();
    const { wrapper, map, router } = await mountMap({}, '/?layer=camptopo');
    const shownRoutes = () =>
      ['hiking', 'mtb', 'ski'].filter((id) => layout(map, `route-${id}`, 'visibility') === 'visible');
    expect(shownRoutes()).toEqual([]);

    await chooseMode(wrapper, 'hiking');
    expect(shownRoutes()).toEqual(['hiking']);
    await chooseMode(wrapper, 'mountain_biking');
    expect(shownRoutes()).toEqual(['mtb']);

    await chooseMode(wrapper, 'skitouring');
    expect(shownRoutes()).toEqual(['ski']);
    expect(layout(map, 'landcover-rock', 'visibility')).toBe('none');
    expect(layout(map, 'label-path-sac', 'visibility')).toBe('none');
    expect(layout(map, 'path-casing', 'visibility')).toBe('none');
    expect(paint(map, 'track', 'line-color')).toBe('#8c8c8c');
    expect(paint(map, 'track', 'line-gap-width')).toBe(0);
    expect(router.currentRoute.value.query.layer).toBe('camptopo-ski');

    await chooseMode(wrapper, 'Base');
    expect(shownRoutes()).toEqual([]);
    expect(layout(map, 'landcover-rock', 'visibility')).toBeUndefined();
    expect(paint(map, 'track', 'line-color')).toBe('#7d5f3d');
    expect(paint(map, 'track', 'line-gap-width')).toBe(2);
    expect(paint(map, 'track', 'line-width')).toBeUndefined();
    expect(router.currentRoute.value.query.layer).toBe('camptopo');
    wrapper.unmount();
  });

  it('draws the setting of a link at once', async () => {
    styleFetched();
    const { wrapper, map } = await mountMap({}, '/?layer=camptopo-ski');

    expect(layer(map, 'route-ski').layout.visibility).toBe('visible');
    expect(layer(map, 'landcover-rock').layout.visibility).toBe('none');
    expect((wrapper.find('.camptopo-modes input:checked').element as HTMLInputElement).value).toBe('ski');
    wrapper.unmount();
  });

  it('writes the names in the language of the UI, and again when it changes', async () => {
    styleFetched();
    const { wrapper, map } = await mountMap({}, '/?layer=camptopo');
    expect(layout(map, 'label-peak', 'text-field')).toEqual(['coalesce', ['get', 'name:fr'], name]);

    (wrapper.vm as unknown as { $language: { current: string } }).$language.current = 'zh_CN';
    await flushPromises();
    expect(layout(map, 'label-peak', 'text-field')).toEqual(['coalesce', ['get', 'name:zh'], name]);
    wrapper.unmount();
  });

  it('keeps the category and the setting on the device, for the next document', async () => {
    styleFetched();
    const first = await mountMap({ documents: [route], rememberSettings: true }, '/routes/1');
    await choose(first.wrapper, 'CampTopo');
    await chooseMode(first.wrapper, 'mountain_biking');
    expect(stored()).toEqual({ category: 'camptopo', campTopo: 'mtb' });
    first.wrapper.unmount();

    const { wrapper, map, router } = await mountMap({ documents: [route], rememberSettings: true }, '/routes/2');
    expect(selectedBase(wrapper)).toBe('CampTopo');
    expect(layer(map, 'route-mtb').layout.visibility).toBe('visible');
    expect(router.currentRoute.value.query.layer).toBe('camptopo-mtb');
    wrapper.unmount();
  });

  it('keeps the layer and its setting on the maps which remember what they show', async () => {
    styleFetched();
    const props = { rememberSettings: true, rememberDisplay: true };
    const first = await mountMap(props);
    await choose(first.wrapper, 'CampTopo');
    await chooseMode(first.wrapper, 'hiking');
    expect(stored('display')).toEqual({ layer: 'camptopo-hike' });
    first.wrapper.unmount();

    const { wrapper, map } = await mountMap(props);
    expect(selectedBase(wrapper)).toBe('CampTopo');
    expect(layer(map, 'route-hiking').layout.visibility).toBe('visible');
    wrapper.unmount();
  });

  it('does not replace the layer a map keeps by changing the setting of a link', async () => {
    styleFetched();
    const props = { rememberSettings: true, rememberDisplay: true };
    const first = await mountMap(props);
    await choose(first.wrapper, 'ESRI World Imagery');
    const kept = stored('display');
    first.wrapper.unmount();

    const { wrapper } = await mountMap(props, '/?layer=camptopo-ski');
    await chooseMode(wrapper, 'hiking');
    expect(stored('display')).toEqual(kept);
    expect(stored()).toMatchObject({ campTopo: 'hike' });
    wrapper.unmount();
  });

  describe('its relief', () => {
    // what is greyed, shaded or drawn over the ground, bottom to top, with the layers of the style it goes between
    const STACK = [
      'camptopo:landcover-rock',
      'grey-map',
      'shading',
      'Expert slopes',
      'IGN Slopes',
      'SwissTopo Slopes',
      'camptopo:c2c-relief',
      'camptopo:water-lake',
      'camptopo:label-peak',
      'Swiss tranquility zones',
    ];
    const stack = (map: Mounted['map']) => ids(map).filter((id) => STACK.includes(id));
    const DEFAULT_ORDER = ['grey-map', 'shading', 'Expert slopes', 'IGN Slopes', 'SwissTopo Slopes'];
    // under CampTopo, with slopes shown
    const IN_STYLE = [
      'camptopo:landcover-rock',
      ...DEFAULT_ORDER,
      'camptopo:c2c-relief',
      'camptopo:water-lake',
      'Swiss tranquility zones',
      'camptopo:label-peak',
    ];
    // and without: the grey of the whole map over all of it
    const GREY_OVER = [
      'camptopo:landcover-rock',
      ...DEFAULT_ORDER.slice(1),
      'camptopo:c2c-relief',
      'camptopo:water-lake',
      'grey-map',
      'Swiss tranquility zones',
      'camptopo:label-peak',
    ];
    const toggleSlope = async (wrapper: Mounted['wrapper'], title: string) => {
      await wrapper
        .findAll('.ol-control-layer-switcher .layer-group')[1]!
        .findAll(':scope > *')
        .find((button) => button.text() === title)!
        .trigger('click');
      await flushPromises();
    };
    const toggleGrey = async (wrapper: Mounted['wrapper'], grey: boolean) => {
      await wrapper.find('.grey-map-toggle input').setValue(grey);
      await flushPromises();
    };

    beforeEach(() => styleFetched());

    it('turns CampTopo to its ski setting while slopes are shown, another one chosen over it for that time', async () => {
      const { wrapper, map, router } = await mountMap({}, '/?layer=camptopo-mtb');
      const checked = () => wrapper.find('.camptopo-modes input:checked').element.parentElement!.textContent!.trim();
      const shown = (group: string) => layout(map, `route-${group}`, 'visibility');

      await toggleSlope(wrapper, 'IGN Slopes');
      expect(checked()).toBe('skitouring');
      expect(shown('ski')).toBe('visible');
      expect(shown('mtb')).toBe('none');
      // the link keeps the user's own setting
      expect(router.currentRoute.value.query.layer).toBe('camptopo-mtb');

      await chooseMode(wrapper, 'hiking');
      await toggleSlope(wrapper, 'SwissTopo Slopes');
      expect(checked()).toBe('hiking');
      expect(shown('hiking')).toBe('visible');

      await toggleSlope(wrapper, 'SwissTopo Slopes');
      expect(checked()).toBe('mountain_biking');
      expect(shown('mtb')).toBe('visible');
      expect(router.currentRoute.value.query.layer).toBe('camptopo-mtb');

      // ski again with the next slopes
      await toggleSlope(wrapper, 'Expert slopes');
      expect(checked()).toBe('skitouring');
      wrapper.unmount();
    });

    it('opens on its ski setting with the slopes of a link', async () => {
      const { wrapper, map } = await mountMap({}, '/?layer=camptopo&slopes=ign');

      expect(layout(map, 'route-ski', 'visibility')).toBe('visible');
      wrapper.unmount();
    });

    it('goes at the anchor of the style with the slopes, the grey under them', async () => {
      const { wrapper, map } = await mountMap({}, '/?layer=camptopo');
      expect(stack(map)).toEqual(GREY_OVER);

      // one slope layer, then another: in the same slot
      await toggleSlope(wrapper, 'IGN Slopes');
      expect(stack(map)).toEqual(IN_STYLE);
      expect(map.layout['grey-map']!.visibility).toBe('visible');
      expect(map.layout['IGN Slopes']!.visibility).toBe('visible');
      await toggleSlope(wrapper, 'SwissTopo Slopes');
      expect(stack(map)).toEqual(IN_STYLE);
      expect(map.layout['IGN Slopes']!.visibility).toBe('none');

      await toggleSlope(wrapper, 'SwissTopo Slopes');
      expect(stack(map)).toEqual(GREY_OVER);
      // the grey map without slopes greys everything, as the raster maps
      await toggleGrey(wrapper, true);
      expect(map.layout['grey-map']!.visibility).toBe('visible');
      expect(stack(map)).toEqual(GREY_OVER);
      wrapper.unmount();
    });

    it('greys the land cover only from the minimum zoom of the expert slopes', async () => {
      state.zoom = 10;
      const { wrapper, map } = await mountMap({}, '/?layer=camptopo');
      await toggleSlope(wrapper, 'Expert slopes');
      await toggleGrey(wrapper, true);
      expect(stack(map)).toEqual(GREY_OVER);

      map.zoom = 11;
      map.fire('moveend');
      await flushPromises();
      expect(stack(map)).toEqual(IN_STYLE);
      wrapper.unmount();
    });

    it('takes back the default order for another base layer and in 3D', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
      const order = ids(map);
      await choose(wrapper, 'CampTopo');
      await toggleSlope(wrapper, 'IGN Slopes');
      expect(stack(map)).toEqual(IN_STYLE);

      await choose(wrapper, 'OpenTopoMap');
      expect(ids(map)).toEqual(order);
      await choose(wrapper, 'CampTopo');
      expect(stack(map)).toEqual(IN_STYLE);

      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(stack(map)).toEqual(IN_STYLE);
      await choose(wrapper, 'Sentinel-2');
      // the vector map of 3D apart
      expect(ids(map).filter((id) => !id.startsWith('vector-'))).toEqual(order);
      await choose(wrapper, 'CampTopo');
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(stack(map)).toEqual(IN_STYLE);
      wrapper.unmount();
    });

    it('keeps the default order, and warns once, when the style has no anchor', async () => {
      const anchorless = { ...style, layers: style.layers.filter((item) => item.id !== 'c2c-relief') };
      vi.mocked(globalThis.fetch).mockImplementation(async () => json(anchorless));
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { wrapper, map } = await mountMap({}, '/?layer=camptopo');
      await toggleSlope(wrapper, 'IGN Slopes');

      expect(stack(map).slice(-7)).toEqual([...DEFAULT_ORDER, 'Swiss tranquility zones', 'camptopo:label-peak']);
      expect(warn).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });

    it('is shaded at a strength of its own in 2D, the relief credited, and as set in 3D', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
      const credits = () => wrapper.find('.ol-attribution').text();
      expect(map.layout.shading!.visibility).toBe('none');
      expect(credits()).not.toContain('Mapterhorn');

      await choose(wrapper, 'CampTopo');
      expect(map.layout.shading!.visibility).toBe('visible');
      expect(map.paint.shading!['hillshade-exaggeration']).toBe(0.35);
      expect(credits()).toContain('Mapterhorn');
      expect(credits()).toContain('Cartes.app');

      // 3D has its own settings: its shading, on with a map without a relief, at the strength of its slider
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(map.layout.shading!.visibility).toBe('visible');
      expect(map.paint.shading!['hillshade-exaggeration']).toBe(0.4);
      await choose(wrapper, 'Sentinel-2');
      expect(map.layout.shading!.visibility).toBe('none');
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      await choose(wrapper, 'OpenTopoMap');
      expect(map.layout.shading!.visibility).toBe('none');
      wrapper.unmount();
    });
  });
});
