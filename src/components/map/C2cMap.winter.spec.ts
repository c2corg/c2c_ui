// The layers of winter of the shared map: which maps have the bulletins and the ski routes, their loading, their places
// in the URL, the click that selects a ski route and its sheet, the bulletin over the map, and the Shift+click
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import type { Router } from 'vue-router';

import C2cMap from './C2cMap.vue';
import type { MapLoaded, MapPointerHandler } from './map-extension';
import { type FakeMap, resetMocks, state } from './maplibre-mock';
import { mountMap as mount } from './test-utils';

import { useYetixStore } from '@/components/yeti/yetix';
import { ApiData } from '@/js/apis/BaseApi';
import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import { getRegionGeoJson } from '@/js/apis/avalanche-regions';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));
vi.mock('@/js/apis/biodivsports-service', () => ({ default: { fetchData: vi.fn() } }));
vi.mock('@/js/apis/respectercestproteger-service', () => ({ default: { hasArea: vi.fn(), identify: vi.fn() } }));
vi.mock('@/js/apis/avalanche-regions', () => ({ getRegionGeoJson: vi.fn() }));
vi.mock('@/js/icons', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/icons')>()),
  iconSvg: ({ iconName }: { iconName: string }) => `<svg data-icon="${iconName}" fill="currentColor"></svg>`,
}));
// no image to decode in jsdom
vi.mock('@/components/yeti/maplibre/icon-images', async (original) => ({
  ...(await original<typeof import('@/components/yeti/maplibre/icon-images')>()),
  addSvgImage: async (
    map: { hasImage(id: string): boolean; addImage(id: string, image: unknown): void },
    id: string
  ) => {
    if (!map.hasImage(id)) map.addImage(id, {});
  },
}));
// the detail of a bulletin has its own specs: the region it is given, and its close button
vi.mock('@/components/yeti/BulletinDetail.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    __esModule: true,
    default: defineComponent({
      name: 'BulletinDetail',
      props: { selected: { type: Object, required: true } },
      emits: ['close'],
      setup:
        (props, { emit }) =>
        () =>
          h(
            'button',
            { class: 'bulletin-stub', onClick: () => emit('close') },
            (props.selected as { regionId: string }).regionId
          ),
    }),
  };
});

const route = (id: number, properties: Record<string, unknown> = {}) => ({
  type: 'Feature',
  geometry: {
    type: 'LineString',
    coordinates: [
      [700000, 5700000 + id],
      [700100, 5700100],
    ],
  },
  properties: { id, start: 'Trelechamp', stop: `Summit ${id}`, ...properties },
});
// the answers of the WMS to the clicks, in turn
let answers: unknown[] = [];
const routeRequests = () => vi.mocked(globalThis.fetch).mock.calls.filter(([url]) => String(url).includes('ensg'));

const outing = (id: number) => ({
  document_id: id,
  type: 'r',
  title: `Route ${id}`,
  geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6.8, 45.9]) }) },
});
const documentHit = {
  layer: { id: 'documents-icon' },
  geometry: { type: 'Point' },
  properties: { key: 'documents:r:2:point' },
};

const SKI_PROPS = { documents: [], snowOverlays: true, skiRoutesSelectable: true };

// a map with the layers of winter loaded, the ski routes shown, at a zoom where they can be selected
const mountWinter = async (props: Record<string, unknown> = {}, path = '/') => {
  const mounted = await mount({ ...SKI_PROPS, ...props }, C2cMap, path);
  const map = state.maps.at(-1)!;
  map.zoom = 12;
  await vi.waitFor(() => expect(map.getLayer('yeti-winter-routes')).toBeDefined());
  await flushPromises();
  return { ...mounted, map };
};

const click = async (map: FakeMap, originalEvent: Record<string, unknown> = {}) => {
  map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent });
  await flushPromises();
};
const escape = async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  await flushPromises();
};
const chip = (wrapper: Awaited<ReturnType<typeof mountWinter>>['wrapper'], title: string) =>
  wrapper.findAll('.overlay-chip').find((element) => element.find('.overlay-chip-title').text() === title)!;
const sheet = (wrapper: Awaited<ReturnType<typeof mountWinter>>['wrapper']) => wrapper.find('.winter-route-sheet');

beforeEach(() => {
  resetMocks();
  window.localStorage.clear();
  answers = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (!String(url).includes('ensg')) throw new Error('no network in tests');
    const features = answers.shift() ?? [];
    return new Response(JSON.stringify({ type: 'FeatureCollection', features }));
  });
  vi.mocked(getRegionGeoJson).mockResolvedValue([
    {
      type: 'Feature',
      properties: { id: 'FR-03', name: 'Mont Blanc', country: 'FR' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [6, 45],
            [7, 45],
            [7, 46],
            [6, 46],
            [6, 45],
          ],
        ],
      },
    },
  ] as never);
  vi.spyOn(avalancheBulletins, 'getLatestDays').mockResolvedValue([]);
  vi.spyOn(avalancheBulletins, 'getRegions').mockResolvedValue([]);
  const yetix = useYetixStoreOfTheMap();
  yetix?.setWinterRoutes([]);
});
afterEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.restoreAllMocks();
});

// each mount has a pinia of its own: nothing to reset before the first one
function useYetixStoreOfTheMap() {
  try {
    return useYetixStore();
  } catch {
    return undefined;
  }
}

// switched on by the user, as a chip does, without keeping it
const showRoutes = async () => {
  useYetixStore().setShowWinterRoute(true, false);
  await flushPromises();
};

describe('C2cMap, the layers of winter', () => {
  it('loads the bulletins and the ski routes once the map offers them, and hides them where it no longer does', async () => {
    const { wrapper } = await mount({ documents: [] }, C2cMap);
    const map = state.maps.at(-1)!;
    await flushPromises();
    expect(map.getLayer('yeti-winter-routes')).toBeUndefined();
    expect(map.getLayer('yeti-bulletins-rated')).toBeUndefined();

    // a form whose activity became one of winter, a list filtered on skitouring...
    await wrapper.setProps({ snowOverlays: true });
    await vi.waitFor(() => expect(map.getLayer('yeti-winter-routes')).toBeDefined());
    expect(map.getLayer('yeti-bulletins-rated')).toBeDefined();
    await showRoutes();
    expect(map.layout['yeti-winter-routes'].visibility).toBe('visible');

    await wrapper.setProps({ snowOverlays: false });
    expect(map.layout['yeti-winter-routes'].visibility).toBe('none');
    expect(useYetixStore().showWinterRoute).toBe(true);
    // loaded once
    await wrapper.setProps({ snowOverlays: true });
    await flushPromises();
    expect(map.getLayersOrder().filter((id) => id === 'yeti-winter-routes')).toHaveLength(1);
    expect(map.layout['yeti-winter-routes'].visibility).toBe('visible');
    wrapper.unmount();
  });
  it('adds nothing to a map removed while the overlays were loading', async () => {
    const warn = vi.spyOn(console, 'warn');
    const { wrapper } = await mount(SKI_PROPS, C2cMap);
    const map = state.maps.at(-1)!;
    // the map is loaded, the import of the overlays is pending
    expect(wrapper.emitted('loaded')).toHaveLength(1);
    expect(map.getLayer('yeti-winter-routes')).toBeUndefined();
    wrapper.unmount();
    await import('@/components/yeti/maplibre/bulletins-overlay');
    await import('@/components/yeti/maplibre/winter-routes-overlay');
    await flushPromises();
    expect(map.removed).toBe(true);
    expect(map.getLayer('yeti-winter-routes')).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });
  it('leaves them to an owner that draws them itself, in the URL as on the other maps', async () => {
    const { wrapper, router } = await mount(
      { documents: [], snowOverlays: true, ownerDrawsBulletinsAndRoutes: true, syncUrl: true },
      C2cMap,
      '/routes?overlays=nivoses'
    );
    const map = state.maps.at(-1)!;
    await flushPromises();
    const yetix = useYetixStore();
    expect(chip(wrapper, 'Avalanche bulletins')).toBeDefined();
    // chips that switch on the flags the overlays of the owner follow
    await chip(wrapper, 'Winter hiking routes').trigger('click');
    await chip(wrapper, 'Avalanche bulletins').trigger('click');
    await flushPromises();
    expect([yetix.showWinterRoute, yetix.showAvalancheBulletins, yetix.showNivoses]).toEqual([true, true, true]);
    expect(router.currentRoute.value.query.overlays).toBe('bulletins,winter-routes,nivoses');
    // and a link says which are shown
    await router.push('/routes?overlays=romma');
    await flushPromises();
    expect([yetix.showWinterRoute, yetix.showAvalancheBulletins, yetix.showNivoses]).toEqual([false, false, false]);
    expect(map.getLayer('yeti-winter-routes')).toBeUndefined();
    // no legend of the routes: the owner has its own
    expect(chip(wrapper, 'Winter hiking routes').find('.overlay-chip-config').exists()).toBe(false);
    wrapper.unmount();
  });
  it('writes them in the URL and reads them from a link, without keeping what the link says', async () => {
    const link = '/map?overlays=winter-routes,bulletins,coverage';
    const { wrapper, router, map } = await mountWinter({ syncUrl: true }, link);
    const yetix = useYetixStore();
    // the coverage is only on the map of Yeti
    expect(yetix.showAreas).toBe(false);
    const overlays = () => (router as Router).currentRoute.value.query.overlays;
    expect([yetix.showWinterRoute, yetix.showAvalancheBulletins]).toEqual([true, true]);
    expect(map.layout['yeti-winter-routes'].visibility).toBe('visible');
    expect(window.localStorage.getItem('Yeti.preferences')).toBeNull();
    await chip(wrapper, 'Avalanche bulletins').trigger('click');
    await flushPromises();
    expect(overlays()).toBe('winter-routes');
    await chip(wrapper, 'Avalanche bulletins').trigger('click');
    await flushPromises();
    expect(overlays()).toBe('bulletins,winter-routes');
    wrapper.unmount();
  });
  it('credits the source of the ski routes while they are shown, with their legend behind the gear', async () => {
    const { wrapper } = await mountWinter();
    const credits = () => wrapper.find('.ol-attribution').text();
    expect(credits()).not.toMatch(/petzl/i);
    await chip(wrapper, 'Winter hiking routes').trigger('click');
    await flushPromises();
    expect(credits()).toMatch(/petzl/i);
    await chip(wrapper, 'Winter hiking routes').find('.overlay-chip-config').trigger('click');
    expect(chip(wrapper, 'Winter hiking routes').text()).toContain('Tricky sections');
    await chip(wrapper, 'Winter hiking routes').trigger('click');
    await flushPromises();
    expect(credits()).not.toMatch(/petzl/i);
    wrapper.unmount();
  });

  describe('a ski route clicked', () => {
    it('is shown in a sheet, which Escape closes with the selection', async () => {
      const { wrapper, map } = await mountWinter();
      await showRoutes();
      answers = [[route(1, { deniv_plus: 1200, deniv_minus: 800, length: 5400 })]];
      await click(map);
      expect(routeRequests()).toHaveLength(1);
      expect(sheet(wrapper).find('h2').text()).toBe('From Trelechamp to Summit 1');
      expect(sheet(wrapper).find('h2 a').exists()).toBe(false);
      expect(
        sheet(wrapper)
          .findAll('dt')
          .map((term) => term.text())
      ).toEqual(['height_diff_up', 'height_diff_down', 'length']);
      expect(sheet(wrapper).findAll('dd')[0].text()).toContain('m');
      // nothing for the sheet but what the page gives
      expect(sheet(wrapper).find('.document-sheet-head button:not(.document-sheet-close)').exists()).toBe(false);
      await escape();
      expect(sheet(wrapper).exists()).toBe(false);
      expect(useYetixStore().winterRoutes).toEqual([]);
      wrapper.unmount();
    });
    it('copes with missing fields', async () => {
      const { wrapper, map } = await mountWinter();
      await showRoutes();
      answers = [[route(1, { start: undefined, stop: undefined, name: 'Haute Route' })]];
      await click(map);
      expect(sheet(wrapper).find('h2').text()).toBe('Haute Route');
      expect(sheet(wrapper).find('dl').exists()).toBe(false);
      answers = [[route(2, { start: undefined, name_fr: 'La Haute', name: 'High' })]];
      await click(map);
      expect(sheet(wrapper).find('h2').text()).toBe('La Haute');
      wrapper.unmount();
    });
    it('lists the routes selected with Shift, and gives them to the actions of the page', async () => {
      const added = vi.fn();
      const Owner = defineComponent({
        setup: () => () =>
          h(C2cMap, SKI_PROPS, {
            'route-actions': ({ routes }: { routes: unknown[] }) =>
              h('button', { class: 'add-routes', onClick: () => added(routes) }, '+'),
          }),
      });
      const { wrapper } = await mount({}, Owner);
      const map = state.maps.at(-1)!;
      map.zoom = 12;
      await vi.waitFor(() => expect(map.getLayer('yeti-winter-routes')).toBeDefined());
      await showRoutes();
      answers = [[route(1)], [route(2, { deniv_plus: 300 })]];
      await click(map);
      await click(map, { shiftKey: true });
      const rows = wrapper.findAll('.winter-route-sheet-rows li');
      expect(rows.map((row) => row.find('.winter-route-sheet-title').text())).toEqual([
        'From Trelechamp to Summit 1',
        'From Trelechamp to Summit 2',
      ]);
      expect(rows[0].find('dl').exists()).toBe(false);
      expect(wrapper.find('.winter-route-sheet h2').text()).toBe('Winter routes · 2');
      await wrapper.find('.winter-route-sheet .add-routes').trigger('click');
      expect(added.mock.calls[0][0]).toHaveLength(2);
      wrapper.unmount();
    });
    it('is left to a document under the pointer, but not to the document of the page', async () => {
      const get = vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      const { wrapper, map } = await mountWinter({ documents: [outing(1), outing(2)] });
      await showRoutes();
      map.rendered = [documentHit];
      await click(map);
      expect(routeRequests()).toHaveLength(0);
      expect(get).toHaveBeenCalled();
      wrapper.unmount();

      // the page of the route 2, alone on its map
      const page = await mountWinter({ documents: [outing(2)] });
      await showRoutes();
      page.map.rendered = [documentHit];
      await click(page.map);
      expect(routeRequests()).toHaveLength(1);
      page.wrapper.unmount();
    });
    it('closes the sheet of a document, and the other way round', async () => {
      vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      const { wrapper, map } = await mountWinter({ documents: [outing(1), outing(2)] });
      await showRoutes();
      map.rendered = [documentHit];
      await click(map);
      expect(wrapper.findAll('.map-document-sheet')).toHaveLength(1);
      expect(sheet(wrapper).exists()).toBe(false);
      map.rendered = [];
      answers = [[route(1)]];
      await click(map);
      expect(wrapper.findAll('.map-document-sheet')).toHaveLength(1);
      expect(sheet(wrapper).exists()).toBe(true);
      map.rendered = [documentHit];
      await click(map);
      expect(wrapper.findAll('.map-document-sheet')).toHaveLength(1);
      expect(sheet(wrapper).exists()).toBe(false);
      expect(useYetixStore().winterRoutes).toEqual([]);
      wrapper.unmount();
    });
    it('does not answer for a click that another one came after, even taken by another layer', async () => {
      let release!: () => void;
      const { wrapper, map } = await mountWinter();
      await showRoutes();
      vi.mocked(globalThis.fetch).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(new Response(JSON.stringify({ type: 'FeatureCollection', features: [route(1)] })));
          })
      );
      await click(map);
      const icon: MapPointerHandler = { priority: 40, onClick: () => true };
      (wrapper.vm as unknown as { addPointerHandler: (h: MapPointerHandler) => void }).addPointerHandler(icon);
      await click(map);
      release();
      await flushPromises();
      expect(sheet(wrapper).exists()).toBe(false);
      wrapper.unmount();
    });
    it('is not asked without the selection of routes, nor kept once the layer is hidden or the map gone', async () => {
      const { wrapper, map } = await mountWinter({ skiRoutesSelectable: false });
      await showRoutes();
      await click(map);
      expect(routeRequests()).toHaveLength(0);
      await wrapper.setProps({ skiRoutesSelectable: true });
      answers = [[route(1)], [route(1)]];
      await click(map);
      expect(sheet(wrapper).exists()).toBe(true);
      await chip(wrapper, 'Winter hiking routes').trigger('click');
      await flushPromises();
      expect(sheet(wrapper).exists()).toBe(false);
      expect(useYetixStore().winterRoutes).toEqual([]);
      await chip(wrapper, 'Winter hiking routes').trigger('click');
      await click(map);
      const yetix = useYetixStore();
      expect(yetix.winterRoutes).toHaveLength(1);
      wrapper.unmount();
      expect(yetix.winterRoutes).toEqual([]);
    });
    it('in 3D, is left to the markers that open something', async () => {
      const { wrapper, map } = await mountWinter({ show3d: true });
      await showRoutes();
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      map.zoom = 12;
      const marker = document.createElement('div');
      marker.className = 'map-3d-marker map-3d-marker-link';
      await click(map, { target: marker });
      expect(routeRequests()).toHaveLength(0);
      // the marker of the page: nothing of its own
      marker.className = 'map-3d-marker';
      await click(map, { target: marker });
      expect(routeRequests()).toHaveLength(1);
      wrapper.unmount();
    });
  });

  describe('the bulletin of a region', () => {
    const openBulletin = async (map: FakeMap) => {
      useYetixStore().setShowAvalancheBulletins(true, false);
      await flushPromises();
      // the regions have their colour: a click anywhere in them
      map.zoom = 8;
      map.rendered = [
        { layer: { id: 'yeti-bulletins-neutral' }, properties: { id: 'FR-03', name: 'Mont Blanc' }, geometry: {} },
      ];
      await click(map);
      map.rendered = [];
      // the button of its card
      document.querySelector<HTMLElement>('.bulletin-sheet .button.is-primary')!.click();
      await flushPromises();
    };

    it('has a card closed by Escape, or by the sheet that takes its place, which it closes in turn', async () => {
      const { wrapper, map } = await mountWinter();
      useYetixStore().setShowAvalancheBulletins(true, false);
      await flushPromises();
      map.zoom = 8;
      map.rendered = [
        { layer: { id: 'yeti-bulletins-neutral' }, properties: { id: 'FR-03', name: 'Mont Blanc' }, geometry: {} },
      ];
      const cardOpen = () => wrapper.find('.bulletin-sheet').exists();
      await click(map);
      expect(cardOpen()).toBe(true);
      await escape();
      expect(cardOpen()).toBe(false);

      await click(map);
      vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      wrapper.vm.openSheet({ document_id: 1, type: 'r', locales: [{ title: 'A route' }] } as never);
      await flushPromises();
      expect(cardOpen()).toBe(false);
      expect(wrapper.find('.document-sheet:not(.bulletin-sheet)').exists()).toBe(true);

      await click(map);
      expect(cardOpen()).toBe(true);
      expect(wrapper.find('.document-sheet:not(.bulletin-sheet)').exists()).toBe(false);

      // a ski route found under the click takes its place, and a click with Shift leaves the selection its sheet
      await showRoutes();
      map.zoom = 12;
      // the regions have their diamond only there
      vi.spyOn(map, 'project').mockReturnValue({ x: 10, y: 10 } as never);
      map.rendered = [
        {
          layer: { id: 'yeti-bulletins-diamonds' },
          properties: { id: 'FR-03', level: 3 },
          geometry: { type: 'Point', coordinates: [6.8, 45.9] },
        },
      ];
      await click(map);
      expect(cardOpen()).toBe(true);
      answers = [[route(1)]];
      await click(map);
      expect(cardOpen()).toBe(false);
      expect(sheet(wrapper).exists()).toBe(true);
      await click(map, { shiftKey: true });
      expect(cardOpen()).toBe(false);
      expect(sheet(wrapper).exists()).toBe(true);
      wrapper.unmount();
    });
    it('stays off just after a tap when newer data comes, and any card leaves its sheet to the routes with Shift', async () => {
      const { wrapper, map } = await mountWinter();
      const { sheet: cards } = wrapper.findComponent(C2cMap).emitted('loaded')![0][0] as MapLoaded;
      const Card = defineComponent({
        props: { opening: Boolean, level: { type: Number, default: 0 } },
        setup: (props) => () => h('div', { class: ['test-card', { off: props.opening }] }, String(props.level)),
      });
      const card = () => wrapper.find('.test-card');
      const event = (originalEvent: object) => ({ originalEvent, point: { x: 10, y: 10 } }) as never;
      const owner = Symbol('card');
      vi.useFakeTimers();
      try {
        cards.open(Card, { level: 2 }, event({ pointerType: 'touch' }), { owner });
        await nextTick();
        expect(card().classes()).toContain('off');
        cards.open(Card, { level: 3 }, undefined, { owner });
        await nextTick();
        expect(card().text()).toBe('3');
        expect(card().classes()).toContain('off');
        vi.advanceTimersByTime(500);
        await nextTick();
        expect(card().classes()).not.toContain('off');
      } finally {
        vi.useRealTimers();
      }

      await showRoutes();
      answers = [[route(1)]];
      await click(map);
      expect(card().exists()).toBe(false);
      expect(sheet(wrapper).exists()).toBe(true);
      await click(map, { shiftKey: true });
      cards.open(Card, {}, event({ shiftKey: true }), { owner });
      await nextTick();
      expect(card().exists()).toBe(false);
      expect(sheet(wrapper).exists()).toBe(true);
      wrapper.unmount();
    });
    it('opens over the map, closed by its button or Escape', async () => {
      const { wrapper, map } = await mountWinter();
      await openBulletin(map);
      const modal = () => document.querySelector('.modal.is-active');
      await vi.waitFor(() => expect(modal()?.querySelector('.bulletin-stub')?.textContent).toBe('FR-03'));
      // over the whole page, not only the map
      expect(wrapper.element.contains(modal())).toBe(false);
      await escape();
      expect(modal()).toBeNull();
      await openBulletin(map);
      (modal()!.querySelector('.bulletin-stub') as HTMLElement).click();
      await nextTick();
      expect(modal()).toBeNull();
      wrapper.unmount();
    });
  });

  describe('a Shift+click', () => {
    type BoxZoom = {
      boxZoomEnd: (map: FakeMap, from: { x: number; y: number }, to: { x: number; y: number }, e: MouseEvent) => void;
    };
    const boxZoomEnd = (map: FakeMap, to: number) =>
      (map.options.boxZoom as BoxZoom).boxZoomEnd(
        map,
        { x: 10, y: 10 },
        { x: 10 + to, y: 10 },
        new MouseEvent('mouseup', { shiftKey: true, clientX: 10 + to, clientY: 10 })
      );

    it('adds a ski route when the pointer did not move, or barely: a drag zooms to the box', async () => {
      const { wrapper, map } = await mountWinter();
      await showRoutes();
      answers = [[route(1)], [route(2)], [route(3)]];
      await click(map);
      // not at all: MapLibre cancels its box zoom
      map.fire('boxzoomcancel', { originalEvent: new MouseEvent('mouseup', { shiftKey: true }) });
      await flushPromises();
      expect(useYetixStore().winterRoutes).toHaveLength(2);
      boxZoomEnd(map, 2);
      await flushPromises();
      expect(useYetixStore().winterRoutes).toHaveLength(3);
      expect(map.boxFits).toEqual([]);

      map.bearing = 30;
      boxZoomEnd(map, 40);
      await flushPromises();
      expect(routeRequests()).toHaveLength(3);
      expect(map.boxFits).toEqual([{ from: { x: 10, y: 10 }, to: { x: 50, y: 10 }, bearing: 30 }]);
      wrapper.unmount();
    });
    it('is a click of the map for all that listens to it, the editor of a track included', async () => {
      const { wrapper, map } = await mountWinter();
      const listener = vi.fn();
      map.on('click', listener);
      map.fire('boxzoomcancel', { originalEvent: new MouseEvent('mouseup', { shiftKey: true }) });
      expect(listener).toHaveBeenCalledOnce();
      wrapper.unmount();
    });
    it('does nothing when Escape cancels the box', async () => {
      const { wrapper, map } = await mountWinter();
      await showRoutes();
      map.fire('boxzoomcancel', { originalEvent: new KeyboardEvent('keydown', { key: 'Escape' }) });
      await flushPromises();
      expect(routeRequests()).toHaveLength(0);
      wrapper.unmount();
    });
    it('opens a document clicked in another tab', async () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      const { wrapper, map } = await mount({ documents: [outing(1), outing(2)] }, C2cMap).then(async (mounted) => {
        await flushPromises();
        return { ...mounted, map: state.maps.at(-1)! };
      });
      map.rendered = [documentHit];
      map.fire('boxzoomcancel', { originalEvent: new MouseEvent('mouseup', { shiftKey: true }) });
      await flushPromises();
      expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/routes\/2$/), '_blank');
      wrapper.unmount();
    });
  });
});
