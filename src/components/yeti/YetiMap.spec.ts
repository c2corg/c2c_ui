import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Component, defineComponent, h, nextTick, onMounted } from 'vue';
import { useRouter } from 'vue-router';

import YetiMap from './YetiMap.vue';
import { wpsAnswer } from './maplibre/yeti-result.spec';
import { YETI_LAYER_PANEL_ID } from './yeti-map-settings';
import { useYetixStore } from './yetix';
import yetixEvents from './yetix-events';

import C2cMap from '@/components/map/C2cMap.vue';
import { baseLayers, inPanelOrder } from '@/components/map/map-layers';
import { storedMapDisplay, storedMapSettings } from '@/components/map/map-url-state';
import { resetMocks, state } from '@/components/map/maplibre-mock';
import { mountMap as mount } from '@/components/map/test-utils';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import fitActivity from '@/js/geo/fixtures/ol-parity/fit-activity.fit.b64?raw';
import { fromLonLat } from '@/js/geo/projection';
import * as toast from '@/js/toast';
import { getPreferences } from '@/js/vue-plugins/local-storage';

vi.mock('maplibre-gl', () => import('@/components/map/maplibre-mock'));
vi.mock('@/js/apis/biodivsports-service', () => ({ default: { fetchData: vi.fn() } }));
vi.mock('@/js/apis/respectercestproteger-service', () => ({ default: { hasArea: vi.fn(), identify: vi.fn() } }));
vi.mock('@/js/icons', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/icons')>()),
  iconSvg: ({ iconName }: { iconName: string }) => `<svg data-icon="${iconName}" fill="currentColor"></svg>`,
}));

// no image to decode in jsdom: the icons are the ones the map is given
vi.mock('./maplibre/icon-images', async (original) => ({
  ...(await original<typeof import('./maplibre/icon-images')>()),
  loadImage: () => Promise.resolve({}),
  addSvgImage: async (
    map: { hasImage(id: string): boolean; addImage(id: string, image: unknown): void },
    id: string
  ) => {
    if (!map.hasImage(id)) map.addImage(id, {});
  },
}));

// the place YetiView gives to the layer panel
const mountYeti = async (path = '/yeti', component: Component = YetiMap) => {
  const target = document.createElement('div');
  target.id = YETI_LAYER_PANEL_ID;
  document.body.appendChild(target);
  const mounted = await mount({}, component, path);
  await flushPromises();
  return { ...mounted, map: state.maps[state.maps.length - 1] };
};

beforeEach(() => {
  resetMocks();
  window.localStorage.clear();
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in tests'));
});
afterEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('YetiMap', () => {
  it('shows the shared map with its 3D view, its place search and its geolocation', async () => {
    const { wrapper } = await mountYeti();
    expect(wrapper.find('.ol-control-3d').exists()).toBe(true);
    expect(wrapper.find('.ol-control-center-on-geolocation').exists()).toBe(true);
    wrapper.unmount();
  });
  it('keeps its waypoints overlay and its grey map apart from those of the other maps, the overlay off', async () => {
    const { wrapper } = await mountYeti();
    expect(wrapper.findComponent(C2cMap).props('overlayScope')).toBe('yeti');
    wrapper.unmount();
  });
  it('takes the legend into fullscreen with the map', async () => {
    const { wrapper } = await mountYeti();
    const container = wrapper.get<HTMLElement>('.yeti-map').element;
    const map = wrapper.getComponent(C2cMap).element as HTMLElement;
    const requestFullscreen = vi.fn(() => Promise.resolve());
    container.requestFullscreen = map.requestFullscreen = requestFullscreen;

    await wrapper.get('.ol-full-screen button').trigger('click');

    expect(requestFullscreen).toHaveBeenCalledOnce();
    expect(requestFullscreen.mock.contexts[0]).toBe(container);
    expect(container.contains(wrapper.get('.legend').element)).toBe(true);
    wrapper.unmount();
  });
  it('starts on the default view, then on the one of the last visit, in the zoom of OpenLayers', async () => {
    const first = await mountYeti();
    expect(first.map.cameras.at(-1)).toMatchObject({ center: [6.25, 45.15], zoom: 5 });
    first.wrapper.unmount();

    getPreferences('Yeti').set('yeti-map-position', { center: fromLonLat([7, 46]), zoom: 12.5 });
    const second = await mountYeti();
    const { center, zoom } = second.map.cameras.at(-1) as { center: number[]; zoom: number };
    expect(center[0]).toBeCloseTo(7);
    expect(center[1]).toBeCloseTo(46);
    expect(zoom).toBe(11.5);
    second.wrapper.unmount();
  });
  it('goes back to the last visit although the map writes its first view in the URL before it is loaded', async () => {
    getPreferences('Yeti').set('yeti-map-position', { center: fromLonLat([7, 46]), zoom: 12.5 });
    const Parent = defineComponent({
      setup() {
        const router = useRouter();
        // after the setup of the map, before its load event
        onMounted(() => void router.replace({ query: { bbox: '-512045,4665546,1312045,6534454' } }));
        return () => h(YetiMap);
      },
    });
    // a style takes longer to load than the URL to change
    const later = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((load) => void setTimeout(load, 20));
    const { wrapper, map, router } = await mountYeti('/yeti', Parent);
    later.mockRestore();
    await vi.waitFor(() => expect(map.cameras.some((camera) => camera.zoom === 11.5)).toBe(true));
    expect(router.currentRoute.value.query.bbox).toBeTruthy();
    wrapper.unmount();
  });
  it('finds again what its map showed: the base layer itself, the tracks and the grey map, the account untouched', async () => {
    const first = await mountYeti();
    const panel = () => document.querySelector(`#${YETI_LAYER_PANEL_ID} .ol-control-layer-switcher`)!;
    const group = (title: string) =>
      [...panel().querySelectorAll('header')].find((header) => header.textContent?.includes(title))!
        .nextElementSibling!;
    const ign = inPanelOrder(baseLayers, true).findIndex((layer) => layer.title === 'IGN maps');
    group('Base layer').children[ign].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const grey = () => panel().querySelector<HTMLInputElement>('.grey-map-toggle input')!;
    grey().click();
    await flushPromises();
    const shared = first.wrapper.findComponent(C2cMap).vm as unknown as {
      toggleDensityOverlay(type: string): void;
    };
    shared.toggleDensityOverlay('route');
    await flushPromises();
    first.wrapper.unmount();
    document.getElementById(YETI_LAYER_PANEL_ID)?.remove();

    const { wrapper, map, router } = await mountYeti();
    expect(router.currentRoute.value.query).toMatchObject({ layer: 'ign', overlays: 'route' });
    expect(map.layout['IGN maps'].visibility).toBe('visible');
    expect(grey().checked).toBe(true);
    expect(window.localStorage.getItem('SyncedPreferences.preferences') ?? '').not.toContain('grey');
    // the document pages keep theirs
    expect(storedMapSettings()).toEqual({});
    expect(storedMapDisplay('')).toEqual({});
    wrapper.unmount();
  });
  it('keeps the view it reopened on when the map goes full screen before any move', async () => {
    getPreferences('Yeti').set('yeti-map-position', { center: fromLonLat([7, 46]), zoom: 12.5 });
    const { wrapper, map } = await mountYeti();
    const cameras = map.cameras.length;
    const shared = wrapper.findComponent(C2cMap).vm as unknown as { fitMapToDocuments(): Promise<unknown> };
    // the rule of a resize and of a full screen change
    await shared.fitMapToDocuments();
    expect(map.cameras).toHaveLength(cameras);
    wrapper.unmount();
  });
  it('leaves the view to the link when it has a bbox', async () => {
    getPreferences('Yeti').set('yeti-map-position', { center: fromLonLat([7, 46]), zoom: 12.5 });
    const { wrapper, map } = await mountYeti('/yeti?bbox=700000,5700000,720000,5720000');
    expect(map.cameras.some((camera) => camera.zoom === 11.5)).toBe(false);
    wrapper.unmount();
  });
  it('stores the position at each move, as the OpenLayers map did, and tells the store the zoom', async () => {
    const { wrapper, map } = await mountYeti();
    const Yetix = useYetixStore();
    map.zoom = 12.04;
    map.fire('moveend');
    await flushPromises();
    expect(Yetix.mapZoom).toBe(13);
    expect(getPreferences('Yeti').get('yeti-map-position')).toMatchObject({ zoom: 13 });
    wrapper.unmount();
  });
  it('gives the extent of the view, for the risk', async () => {
    const { wrapper } = await mountYeti();
    const [west, south, east, north] = (wrapper.vm as unknown as { getExtent: (p?: string) => number[] }).getExtent(
      'EPSG:3857'
    );
    expect(west).toBeLessThan(east);
    expect(south).toBeLessThan(north);
    wrapper.unmount();
  });
  it('keeps its layer choices under the names of the portal, in the panel of the page', async () => {
    const { wrapper } = await mountYeti();
    const panel = document.querySelector(`#${YETI_LAYER_PANEL_ID} .ol-control-layer-switcher`)!;
    expect(panel).not.toBeNull();
    // the group under the header of the base layers (the sections of Yeti come before)
    const baseHeader = [...panel.querySelectorAll('header')].find(
      (header) => header.querySelector('span')?.textContent?.trim() === 'Base layer'
    )!;
    baseHeader.nextElementSibling!.children[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flushPromises();
    const stored = JSON.parse(window.localStorage.getItem('DocumentMap.preferences') ?? '{}');
    expect(stored['yeti-map-settings']).toEqual({ category: 'ortho' });
    expect(stored.settings).toBeUndefined();
    wrapper.unmount();
  });

  describe('the bulletins and the ski routes', () => {
    const skiRoute = (id: number) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [6.8, 45.9],
          [6.81, 45.91],
        ],
      },
      properties: { id, start: 'Trelechamp', stop: `Summit ${id}` },
    });
    // the routes selected on the map, then "+" in their sheet
    const addSelected = async (routes: ReturnType<typeof skiRoute>[]) => {
      const added: unknown[] = [];
      const listen = (feature: unknown) => added.push(feature);
      yetixEvents.on('addFeature', listen);
      const message = vi.spyOn(toast, 'toast').mockReturnValue(undefined as never);
      const mounted = await mountYeti();
      const Yetix = useYetixStore();
      Yetix.setShowWinterRoute(true);
      Yetix.setWinterRoutes(routes);
      await flushPromises();
      const button = mounted.wrapper.get('.winter-route-sheet .sheet-outing-button');
      expect(button.attributes()).toMatchObject({ title: 'Add to my outing', 'aria-label': 'Add to my outing' });
      await button.trigger('click');
      await flushPromises();
      yetixEvents.off('addFeature', listen);
      return { ...mounted, Yetix, added, message };
    };

    it('adds the route selected to the outing under its name, and opens it', async () => {
      const { wrapper, Yetix, added, message } = await addSelected([skiRoute(1)]);
      expect(added).toEqual([skiRoute(1)]);
      expect(Yetix.featuresTitle).toBe('From Trelechamp to Summit 1');
      expect(Yetix.activeTab).toBe(2);
      expect([Yetix.showWinterRoute, Yetix.winterRoutes.length]).toEqual([false, 0]);
      expect(wrapper.find('.winter-route-sheet').exists()).toBe(false);
      expect((message.mock.calls[0][0].message as HTMLElement).textContent).toContain('1 route added to your outing');
      wrapper.unmount();
    });
    it('adds several routes, counted before the selection goes', async () => {
      const { wrapper, added, message } = await addSelected([skiRoute(1), skiRoute(2)]);
      expect(added).toHaveLength(2);
      expect((message.mock.calls[0][0].message as HTMLElement).textContent).toContain('2 routes added to your outing');
      wrapper.unmount();
    });
    it('adds the track of the route or the outing whose sheet is open, and closes the sheet', async () => {
      const line = [
        [6.8, 45.9, 1300],
        [6.81, 45.91, 1400],
      ];
      const outing = { document_id: 7, type: 'o', title: 'Col du Joly' };
      let answer!: (value: unknown) => void;
      vi.spyOn(c2c.outing as DocumentService, 'get').mockReturnValue(
        new Promise((resolve) => (answer = resolve)) as never
      );
      const message = vi.spyOn(toast, 'toast').mockReturnValue(undefined as never);
      const { wrapper } = await mountYeti();
      const Yetix = useYetixStore();
      wrapper.findComponent(C2cMap).vm.openSheet(outing as never);
      await flushPromises();
      // its track is not known yet
      const button = wrapper.get<HTMLButtonElement>('.map-document-sheet .sheet-outing-button');
      expect(button.element.disabled).toBe(true);

      const coordinates = line.map(([lon, lat, elevation]) => [...fromLonLat([lon, lat]), elevation]);
      const geom_detail = JSON.stringify({ type: 'LineString', coordinates });
      answer({ data: { ...outing, geometry: { geom_detail } } });
      await flushPromises();
      expect(button.element.disabled).toBe(false);
      await button.trigger('click');
      await flushPromises();

      expect(Yetix.features).toHaveLength(1);
      expect(Yetix.features[0][1]).toEqual([expect.closeTo(6.81), expect.closeTo(45.91), 1400]);
      expect([Yetix.featuresTitle, Yetix.activeTab]).toEqual(['Col du Joly', 2]);
      expect(wrapper.find('.map-document-sheet').exists()).toBe(false);
      expect((message.mock.calls[0][0].message as HTMLElement).textContent).toContain('Col du Joly');
      wrapper.unmount();
    });
    it('adds a track from the list of those under a click, whole, and says when it cannot be loaded', async () => {
      const { wrapper } = await mountYeti();
      const Yetix = useYetixStore();
      const message = vi.spyOn(toast, 'toast').mockReturnValue(undefined as never);
      const close = vi.fn();
      const slot = mount(
        {},
        defineComponent({
          setup: () => () =>
            h(
              'div',
              wrapper.findComponent(C2cMap).vm.$slots['track-actions']!({
                document: { document_id: 7, type: 'r' },
                close,
              } as never)
            ),
        })
      );
      const button = (await slot).wrapper.get('.sheet-outing-button');
      const get = vi.spyOn(c2c.route as DocumentService, 'get').mockRejectedValueOnce(new Error('offline'));
      await button.trigger('click');
      await flushPromises();
      expect(message).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }));
      expect([close.mock.calls.length, Yetix.features.length]).toEqual([0, 0]);

      const coordinates = [
        [...fromLonLat([6, 45]), 1200],
        [...fromLonLat([6.1, 45.1]), 1300],
      ];
      get.mockResolvedValueOnce({
        data: {
          document_id: 7,
          type: 'r',
          title: 'Col du Joly',
          geometry: { geom_detail: JSON.stringify({ type: 'LineString', coordinates }) },
        },
      } as never);
      await button.trigger('click');
      await flushPromises();
      expect(close).toHaveBeenCalledOnce();
      expect(Yetix.features[0][1][2]).toBe(1300);
      expect(Yetix.featuresTitle).toBe('Col du Joly');
      wrapper.unmount();
    });
    it('opens the bulletin of the region clicked in the panel, without a card on the map', async () => {
      const { wrapper, map } = await mountYeti();
      const Yetix = useYetixStore();
      Yetix.setShowAvalancheBulletins(true, false);
      await flushPromises();
      // the regions have their colour: a click anywhere in them
      map.zoom = 8;
      map.rendered = [
        { layer: { id: 'yeti-bulletins-neutral' }, properties: { id: 'FR-03', name: 'Mont Blanc' }, geometry: {} },
      ];
      map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: {} });
      await flushPromises();
      expect(Yetix.selectedBulletin).toEqual({ regionId: 'FR-03', name: 'Mont Blanc' });
      expect(wrapper.find('.document-sheet').exists()).toBe(false);

      // the map in fullscreen hides the panel: left before the bulletin opens
      Yetix.setSelectedBulletin(null);
      let left!: () => void;
      const exitFullscreen = vi.fn(() => new Promise<void>((resolve) => (left = resolve)));
      Object.defineProperty(document, 'fullscreenElement', {
        value: wrapper.get('.yeti-map').element,
        configurable: true,
      });
      Object.defineProperty(document, 'exitFullscreen', { value: exitFullscreen, configurable: true });
      try {
        map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: {} });
        await flushPromises();
        expect(exitFullscreen).toHaveBeenCalledOnce();
        expect(Yetix.selectedBulletin).toBeNull();
        left();
        await flushPromises();
        expect(Yetix.selectedBulletin).toEqual({ regionId: 'FR-03', name: 'Mont Blanc' });
      } finally {
        Reflect.deleteProperty(document, 'fullscreenElement');
        Reflect.deleteProperty(document, 'exitFullscreen');
      }
      wrapper.unmount();
    });
    it('shows what a link says, the coverage too, without keeping the choice, and writes what is shown', async () => {
      const { wrapper, map, router } = await mountYeti('/yeti?overlays=coverage,bulletins,winter-routes');
      const Yetix = useYetixStore();
      expect([Yetix.showAreas, Yetix.showAvalancheBulletins, Yetix.showWinterRoute]).toEqual([true, true, true]);
      expect(map.layout['yeti-winter-routes'].visibility).toBe('visible');
      expect(map.layout['yeti-bulletins-rated'].visibility).toBe('visible');
      expect(getPreferences('Yeti').get('yeti-map-layers-overlays')).toBeFalsy();
      const query = () => router.currentRoute.value.query;
      expect(query()).toEqual({ overlays: 'coverage,bulletins,winter-routes' });
      Yetix.setShowAreas(false);
      Yetix.setShowNivoses(true);
      await flushPromises();
      expect(query()).toEqual({ overlays: 'bulletins,winter-routes,nivoses' });
      wrapper.unmount();
    });
  });

  describe('the route', () => {
    const route = [
      [
        [6, 45, 1200],
        [6.1, 45.1, 0],
      ],
    ];
    const sharedMap = (wrapper: Awaited<ReturnType<typeof mountYeti>>['wrapper']) => wrapper.findComponent(C2cMap);

    it('is edited by the editor of the shared map while the edit mode is on, and the panels see what is drawn', async () => {
      const { wrapper } = await mountYeti();
      const Yetix = useYetixStore();
      Yetix.setFeatures(route);
      expect(sharedMap(wrapper).props('edit')).toBeNull();

      Yetix.setEditMode(true);
      await nextTick();
      const edit = sharedMap(wrapper).props('edit')!;
      expect(edit).toMatchObject({ pointEditable: false, linesEditable: true, key: 1 });
      expect(edit.geometry.lines[0][0]).toEqual([6, 45, 1200, NaN]);
      expect(sharedMap(wrapper).props('editClosable')).toBe(true);

      // drawn: the store has the lines, and the length of the route
      const drawn = {
        point: null,
        lines: [
          [
            [6, 45, 1200, NaN],
            [6.1, 45.1, NaN, NaN],
            [6.2, 45.2, NaN, NaN],
          ],
        ],
      };
      sharedMap(wrapper).vm.$emit('edit', drawn);
      await nextTick();
      expect(Yetix.features).toEqual([
        [
          [6, 45, 1200],
          [6.1, 45.1, 0],
          [6.2, 45.2, 0],
        ],
      ]);
      expect(Yetix.featuresLength).toBe(3);
      // the editor has what it gave: nothing new for it
      expect(sharedMap(wrapper).props('edit')!.geometry).toBe(drawn);

      // a panel changes the route (the elevations): the editor is given it
      Yetix.setFeatures([
        [
          [6, 45, 1300],
          [6.1, 45.1, 1400],
        ],
      ]);
      await nextTick();
      const given = sharedMap(wrapper).props('edit')!;
      expect(given.geometry).not.toBe(drawn);
      expect(given.geometry.lines[0][1]).toEqual([6.1, 45.1, 1400, NaN]);
      // the same edition: its history goes on
      expect(given.key).toBe(1);

      sharedMap(wrapper).vm.$emit('edit-end');
      await nextTick();
      expect(Yetix.editMode).toBe(false);
      expect(sharedMap(wrapper).props('edit')).toBeNull();
      wrapper.unmount();
    });
    it('takes the route from a GPS file dropped on the map', async () => {
      const { wrapper } = await mountYeti();
      const Yetix = useYetixStore();
      const gpx =
        '<gpx><trk><name>Col</name><trkseg><trkpt lat="45" lon="6"><ele>1200</ele></trkpt><trkpt lat="45.1" lon="6.1"><ele>1300</ele></trkpt></trkseg></trk></gpx>';
      const file = { name: 'col.gpx', text: () => Promise.resolve(gpx) };

      await wrapper.find('.yeti-map').trigger('drop', { dataTransfer: { files: [file] } });
      await vi.waitFor(() => expect(Yetix.features).toHaveLength(1));

      expect(Yetix.features[0][1]).toEqual([6.1, 45.1, 1300]);
      expect(Yetix.featuresTitle).toBe('Col');
      wrapper.unmount();
    });
    it('imports a FIT file dropped on the map as bytes', async () => {
      const { wrapper } = await mountYeti();
      const bytes = Uint8Array.from(atob(fitActivity.trim()), (char) => char.charCodeAt(0));
      const file = { name: 'activity.fit', arrayBuffer: async () => bytes.buffer };
      await wrapper.find('.yeti-map').trigger('drop', { dataTransfer: { files: [file] } });

      const Yetix = useYetixStore();
      await vi.waitFor(() => expect(Yetix.features[0]?.length).toBeGreaterThan(1));
      expect(Yetix.featuresTitle).toBe('activity');
      wrapper.unmount();
    });
    it('does not replace the saved route with out-of-range GPS coordinates', async () => {
      const { wrapper } = await mountYeti();
      const Yetix = useYetixStore();
      Yetix.setFeatures(route);
      Yetix.setFeaturesTitle('Saved route');
      const saved = getPreferences('Yeti').get('yeti-map-features');
      const notice = vi.spyOn(toast, 'toast').mockReturnValue(undefined as never);
      const gpx = '<gpx><rte><rtept lat="91" lon="6"/><rtept lat="45" lon="7"/></rte></gpx>';
      const file = { name: 'invalid.gpx', text: () => Promise.resolve(gpx) };
      await wrapper.find('.yeti-map').trigger('drop', { dataTransfer: { files: [file] } });

      await vi.waitFor(() => expect(notice).toHaveBeenCalled());
      expect(Yetix.features).toEqual(route);
      expect(Yetix.featuresTitle).toBe('Saved route');
      expect(getPreferences('Yeti').get('yeti-map-features')).toEqual(saved);
      wrapper.unmount();
    });
    it('shows the legend of the layers on show', async () => {
      const { wrapper } = await mountYeti();
      expect(wrapper.find('.legend').exists()).toBe(true);
      wrapper.unmount();
    });
    it('starts the history of the edition again when the edit mode is turned on again', async () => {
      const { wrapper } = await mountYeti();
      const Yetix = useYetixStore();
      Yetix.setFeatures(route);
      Yetix.setEditMode(true);
      await nextTick();
      Yetix.setEditMode(false);
      await nextTick();
      Yetix.setEditMode(true);
      await nextTick();
      expect(sharedMap(wrapper).props('edit')!.key).toBe(2);
      wrapper.unmount();
    });
    it('shows the place of a route of Camptocamp without detail, at the minimum zoom of Yeti (one more than the map)', async () => {
      vi.spyOn(c2c.route as DocumentService, 'getCooked').mockResolvedValue({
        data: {
          title: 'Col du Joly',
          geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) }), geom_detail: null },
        },
      } as never);
      const { wrapper, map } = await mountYeti('/yeti/12');
      await flushPromises();
      const Yetix = useYetixStore();
      expect(Yetix.features).toEqual([]);
      expect(map.zoom).toBe(Yetix.VALID_MINIMUM_MAP_ZOOM - 1);
      expect(map.zoom).toBe(12);
      wrapper.unmount();
    });
    it('leaves the route and the view of the user when it was replaced while the route of Camptocamp was asked', async () => {
      let answer!: (value: unknown) => void;
      vi.spyOn(c2c.route as DocumentService, 'getCooked').mockReturnValue(
        new Promise((resolve) => (answer = resolve)) as never
      );
      const { wrapper, map } = await mountYeti('/yeti/12');
      const Yetix = useYetixStore();
      const imported = [
        [
          [7, 46, 100],
          [7.1, 46.1, 200],
        ],
      ];
      Yetix.setFeatures(imported);
      Yetix.setFeaturesTitle('Imported');
      const cameras = map.cameras.length;
      answer({
        data: {
          title: 'Col du Joly',
          geometry: {
            geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) }),
            geom_detail: JSON.stringify({
              type: 'LineString',
              coordinates: [fromLonLat([6, 45]), fromLonLat([6.1, 45.1])],
            }),
          },
        },
      });
      await flushPromises();
      expect(Yetix.features).toEqual(imported);
      expect(Yetix.featuresTitle).toBe('Imported');
      // not framed either
      expect(map.cameras).toHaveLength(cameras);
      wrapper.unmount();
    });
    it('keeps an edited linked route when reloading its address', async () => {
      const fetch = vi.spyOn(c2c.route as DocumentService, 'getCooked').mockResolvedValue({
        data: {
          title: 'Col du Joly',
          geometry: {
            geom_detail: JSON.stringify({ type: 'LineString', coordinates: route[0].map(fromLonLat) }),
          },
        },
      } as never);
      const first = await mountYeti('/yeti/12');
      useYetixStore().setFeatures([[...route[0], [6.2, 45.2, 1420]]]);
      await nextTick();
      first.wrapper.unmount();
      document.getElementById(YETI_LAYER_PANEL_ID)?.remove();

      const { wrapper } = await mountYeti(
        '/yeti/12',
        defineComponent({
          setup() {
            useYetixStore().setDefault();
            return () => h(YetiMap);
          },
        })
      );
      expect(useYetixStore().features[0][2]).toEqual([expect.closeTo(6.2, 4), expect.closeTo(45.2, 4), 1420]);
      expect(fetch).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });
    it('gives the credits of the overlays to the attributions of the map', async () => {
      const { wrapper } = await mountYeti();
      const Yetix = useYetixStore();
      Yetix.setYetiData(wpsAnswer());
      await flushPromises();
      expect(wrapper.findAll('.ol-attribution li').map((li) => li.text())).toContain('IGN');
      Yetix.setYetiData(null);
      await flushPromises();
      expect(wrapper.findAll('.ol-attribution li').map((li) => li.text())).not.toContain('IGN');
      wrapper.unmount();
    });
    it('shows a route of Camptocamp, with its title, and leaves its address once it is emptied', async () => {
      vi.spyOn(c2c.route as DocumentService, 'getCooked').mockResolvedValue({
        data: {
          title: 'Col du Joly',
          geometry: {
            geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) }),
            geom_detail: JSON.stringify({
              type: 'LineString',
              coordinates: [fromLonLat([6, 45]), fromLonLat([6.1, 45.1])],
            }),
          },
        },
      } as never);
      const { wrapper, router } = await mountYeti('/yeti/12');
      await flushPromises();
      const Yetix = useYetixStore();
      expect(Yetix.features).toHaveLength(1);
      expect(Yetix.featuresTitle).toBe('Col du Joly');
      expect(router.currentRoute.value.path).toBe('/yeti/12');

      Yetix.setFeatures([]);
      await flushPromises();
      expect(router.currentRoute.value.path).toBe('/yeti');
      expect(Yetix.featuresTitle).toBe('New route');
      wrapper.unmount();
    });
  });
});
