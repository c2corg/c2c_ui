import { flushPromises } from '@vue/test-utils';
import type { FeatureCollection } from 'geojson';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Component, defineComponent, h, reactive } from 'vue';
import type { LocationQueryRaw, Router } from 'vue-router';

import C2cMap from './C2cMap.vue';
import type { MapPointerHandler } from './map-extension';
import { FakeMap, resetMocks, state } from './maplibre-mock';
import { mountMap as mount } from './test-utils';
import { storeWaypointsOverlay } from './waypoints-overlay';

import { useYetixStore } from '@/components/yeti/yetix';
import { ApiData } from '@/js/apis/BaseApi';
import biodivSportsService from '@/js/apis/biodivsports-service';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import respecterCestProtegerService from '@/js/apis/respectercestproteger-service';
import bus from '@/js/event-bus';
import { extentToLonLat, fromLonLat } from '@/js/geo/projection';
import type { EditGeometry } from '@/js/geo/track-edit/track-ops';
import { useAppSettingsStore } from '@/stores/app-settings';
import { useOfflineStore } from '@/stores/offline';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));
// whether the camera view had the sheet of a summit to close
const { stepBack } = vi.hoisted(() => ({ stepBack: vi.fn(() => false) }));
// the camera view (its own specs: panorama-camera.spec.ts, panorama.spec.ts): what it is given, its events
vi.mock('./CameraView.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    // a module, as the import of a component: defineAsyncComponent takes its default
    __esModule: true,
    default: defineComponent({
      name: 'CameraView',
      props: {
        position: { type: Array, required: true },
        lines: { type: Array, required: true },
        waypoints: { type: Array, default: () => [] },
      },
      emits: ['close', 'show', 'open'],
      setup: (props, { expose }) => {
        expose({ stepBack: () => stepBack() });
        return () =>
          h('div', {
            class: 'camera-view-stub',
            'data-position': JSON.stringify(props.position),
            'data-lines': JSON.stringify(props.lines),
            'data-waypoints': JSON.stringify((props.waypoints as { document_id: number }[]).map((w) => w.document_id)),
          });
      },
    }),
  };
});
vi.mock('@/js/apis/biodivsports-service', () => ({ default: { fetchData: vi.fn() } }));
vi.mock('@/js/apis/respectercestproteger-service', () => ({ default: { hasArea: vi.fn(), identify: vi.fn() } }));
// the specs don't load Font Awesome: a plain icon
vi.mock('@/js/icons', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/icons')>()),
  iconSvg: ({ iconName }: { iconName: string }) => `<svg data-icon="${iconName}" fill="currentColor"></svg>`,
}));

// the widths of the map either side of the narrowest one where the sync call is a card (measured, see C2cMap.vue)
const NARROW_MAP_WIDTH = 300;
const WIDE_MAP_WIDTH = 800;

const mountMap = async (props: Record<string, unknown> = {}, path = '/') => {
  const mounted = await mount(props, C2cMap, path);
  await flushPromises();
  return { ...mounted, map: state.maps[state.maps.length - 1] };
};

// a page whose link shows the protection areas
const SHOWN = '/?protection=1';
const point = (lon: number, lat: number) => JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) });
const line = (...lonLats: [number, number][]) =>
  JSON.stringify({ type: 'LineString', coordinates: lonLats.map((lonLat) => fromLonLat(lonLat)) });

const route = { document_id: 1, type: 'r', geometry: { geom: point(6.8, 45.9) } };
const waypoint = (id: number, type: string, lon: number) => ({
  document_id: id,
  type: 'w',
  waypoint_type: type,
  geometry: { geom: point(lon, 45.9) },
});

// the features drawn of the documents
const drawn = (map: FakeMap) => (map.data.documents as FeatureCollection).features;
const drawnKeys = (map: FakeMap) => drawn(map).map((feature) => feature.properties!.key);

const selectedTitles = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
  wrapper.findAll('.ol-control-layer-switcher .layer-group').map((group) =>
    group
      .findAll(':scope > .selected')
      .map((button) => button.text())
      .join('+')
  );

beforeEach(() => {
  resetMocks();
  // no network: a vector map shown in 3D gets no style unless the test gives one (a failed style is not cached)
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in tests'));
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('C2cMap', () => {
  it('draws the markers as discs of their colour, the icon in white on them', async () => {
    const { wrapper, map } = await mountMap({ documents: [waypoint(3, 'summit', 6.8)] });
    const { circleRadius, circleFill, circleStroke, icon, zoomScaled } = drawn(map)[0].properties!;
    // the radius zoomed in: the layers draw it smaller zoomed out
    expect({ circleRadius, circleFill, circleStroke, size: String(icon).split(':')[1], zoomScaled }).toEqual({
      circleRadius: 14,
      circleFill: '#008000',
      circleStroke: undefined,
      size: '17',
      zoomScaled: true,
    });
    wrapper.unmount();
  });
  it('draws the markers of the other documents with a fixed radius, their discs translucent', async () => {
    const { wrapper, map } = await mountMap({ documents: [route] });
    const { circleRadius, icon, marker, zoomScaled } = drawn(map)[0].properties!;
    expect({ circleRadius, size: String(icon).split(':')[1], marker, zoomScaled }).toEqual({
      circleRadius: 15,
      size: '18',
      marker: true,
      zoomScaled: undefined,
    });
    wrapper.unmount();
  });
  it('draws the images of an outing once they are located away from it', async () => {
    const outing = reactive({
      document_id: 2,
      type: 'o',
      geometry: { geom: point(6.8, 45.9) },
      associations: { images: [{ document_id: 5, type: 'i', geometry: { geom: null as string | null } }] },
    });
    const { wrapper, map } = await mountMap({ documents: [outing] });
    expect(drawnKeys(map)).toEqual(['documents:o:2:point']);

    outing.associations.images[0]!.geometry = { geom: point(6.84, 45.9) };
    await flushPromises();

    expect(drawnKeys(map)).toEqual(['documents:o:2:point', 'images:i:5:point']);
    wrapper.unmount();
  });
  it('draws the documents, their waypoints, and the images of an outing away from it', async () => {
    const outing = {
      document_id: 2,
      type: 'o',
      geometry: { geom: point(6.8, 45.9), geom_detail: line([6.8, 45.9], [6.81, 45.91]) },
      associations: {
        waypoints: [waypoint(3, 'summit', 6.82), waypoint(4, 'virtual', 6.83)],
        images: [{ document_id: 5, type: 'i', geometry: { geom: point(6.84, 45.9) } }],
      },
    };
    const { wrapper, map } = await mountMap({ documents: [outing] });

    // the line alone, without the point of the outing; no virtual waypoint
    expect(drawnKeys(map)).toEqual(['documents:o:2:detail', 'waypoints:w:3:point', 'images:i:5:point']);
    const [track, summit] = drawn(map);
    expect(track.properties).toMatchObject({ casing: '#404040', casingWidth: 4.5, stroke: 'yellow', strokeWidth: 2.5 });
    expect(track.geometry).toMatchObject({ type: 'LineString' });
    expect((track.geometry as { coordinates: number[][] }).coordinates[0][0]).toBeCloseTo(6.8, 6);
    expect(summit.properties).toMatchObject({ circleRadius: 14, group: 'waypoints' });
    wrapper.unmount();
  });

  it('draws the waypoints of the routes of an outing, which has none of its own', async () => {
    const outing = {
      document_id: 2,
      type: 'o',
      geometry: { geom: point(6.8, 45.9), geom_detail: line([6.8, 45.9], [6.81, 45.91]) },
      associations: { route_waypoints: [waypoint(3, 'summit', 6.82), waypoint(4, 'virtual', 6.83)] },
    };
    const { wrapper, map } = await mountMap({ documents: [outing] });

    expect(drawnKeys(map)).toEqual(['documents:o:2:detail', 'waypoints:w:3:point']);
    wrapper.unmount();
  });

  describe('fits an outing', () => {
    // about 7.8 km of track, on a route whose summit is about 78 km away
    const outing = (figures: Record<string, unknown>) => ({
      document_id: 2,
      type: 'o',
      geometry: { geom: point(6.8, 45.9), geom_detail: line([6.8, 45.9], [6.9, 45.91]) },
      associations: { route_waypoints: [waypoint(3, 'summit', 7.8)] },
      ...figures,
    });
    // of the last extent the map was fitted to
    const east = (map: FakeMap) => (map.cameras.findLast(({ bounds }) => bounds)!.bounds as number[])[2];
    const open3d = async (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) => {
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
    };

    it('on its track when it covers the outing, in 2D and in 3D, the waypoints of its routes still drawn', async () => {
      const { wrapper, map } = await mountMap({ documents: [outing({ length_total: 8000 })], show3d: true });
      expect(east(map)).toBeCloseTo(6.9, 6);
      expect(drawnKeys(map)).toContain('waypoints:w:3:point');

      await open3d(wrapper);
      expect(east(map)).toBeCloseTo(6.9, 6);
      wrapper.unmount();
    });

    it('with the waypoints of its routes when the track is a part of it, or when nothing tells', async () => {
      for (const figures of [{ length_total: 20000 }, {}]) {
        const { wrapper, map } = await mountMap({ documents: [outing(figures)], show3d: true });
        expect(east(map)).toBeCloseTo(7.8, 6);

        await open3d(wrapper);
        expect(east(map)).toBeCloseTo(7.8, 6);
        wrapper.unmount();
      }
    });

    it('with the waypoints of its routes in the editor', async () => {
      const { wrapper, map } = await mountMap({
        documents: [outing({ length_total: 8000 })],
        edit: { geometry: { point: null, lines: [] }, pointEditable: false, linesEditable: true, key: 'new' },
      });
      expect(east(map)).toBeCloseTo(7.8, 6);
      wrapper.unmount();
    });
  });

  it('draws the two versions of the diff: the old one in red under the new one in green', async () => {
    const version = (lon: number) => ({
      ...route,
      geometry: { geom: point(lon, 45.9), geom_detail: line([lon, 45.9], [6.9, 46]) },
    });
    const { wrapper, map } = await mountMap({ oldDocument: version(6.8), newDocument: version(6.81) });

    const styles = drawn(map).map(({ properties, geometry }) => [
      properties!.key,
      geometry.type === 'Point' ? properties!.circleFill : properties!.stroke,
    ]);
    expect(styles).toEqual([
      ['old:r:1:point', 'rgba(255, 0, 0, 0.5)'],
      ['old:r:1:detail', 'red'],
      ['new:r:1:point', 'rgba(0, 255, 0, 0.9)'],
      ['new:r:1:detail', 'green'],
    ]);
    wrapper.unmount();
  });

  describe('on pointer move', () => {
    const move = (map: FakeMap, buttons = 0) =>
      map.fire('mousemove', { point: { x: 10, y: 10 }, originalEvent: { buttons } });

    it('highlights the hovered document, and tells the page only when it changes', async () => {
      const { wrapper, map } = await mountMap({ documents: [route] });
      map.rendered = [
        { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:1:point' } },
      ];

      move(map);
      move(map);
      await flushPromises();
      expect(drawn(map)[0].properties).toMatchObject({ circleRadius: 20, circleSort: 101 });

      map.rendered = [];
      move(map);
      move(map);
      await flushPromises();

      expect(wrapper.emitted('highlight-document')).toEqual([[route], [null]]);
      expect(drawn(map)[0].properties).toMatchObject({ circleRadius: 15 });
      wrapper.unmount();
    });
  });

  describe('on click', () => {
    const click = (map: FakeMap, originalEvent: Record<string, unknown> = {}) =>
      map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent });

    it('takes the marker reached along the hovered track, drawn above it', async () => {
      const other = { ...route, document_id: 2 };
      const { wrapper, map } = await mountMap({ documents: [route, other] });
      vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      // the red track first: queryRenderedFeatures gives the topmost first
      map.rendered = [
        {
          layer: { id: 'highlighted-stroke' },
          geometry: { type: 'LineString' },
          properties: { key: 'documents:r:1:detail' },
        },
        { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:2:point' } },
      ];

      map.fire('mousemove', { point: { x: 10, y: 10 }, originalEvent: { buttons: 0 } });
      expect(wrapper.emitted('highlight-document')!.at(-1)).toEqual([other]);

      click(map);
      await flushPromises();
      expect(wrapper.find('.document-sheet').exists()).toBe(true);
      expect(vi.mocked((c2c.route as DocumentService).get).mock.calls[0][0]).toBe(2);
      wrapper.unmount();
    });

    it('opens the sheet of the document clicked, at once, or the document in a new tab with ctrl', async () => {
      const { wrapper, map } = await mountMap({ documents: [route, { ...route, document_id: 2 }] });
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      map.rendered = [
        { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:2:point' } },
      ];

      click(map);
      await flushPromises();
      expect(push).not.toHaveBeenCalled();
      expect(wrapper.find('.document-sheet').exists()).toBe(true);
      expect(wrapper.find('.document-sheet').classes()).not.toContain('is-opening');

      click(map, { ctrlKey: true });
      expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/routes\/2$/), '_blank');
      wrapper.unmount();
    });

    it('keeps the path of the site in the URL of the new tab with a hash router', async () => {
      const { wrapper, map } = await mountMap({ documents: [route, { ...route, document_id: 2 }] });
      const url = window.location.href;
      window.history.replaceState(null, '', '/c2c_ui/master/#/metaskirando');
      vi.spyOn(wrapper.vm.$router, 'resolve').mockReturnValue({ href: '#/routes/2' } as never);
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      map.rendered = [
        { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:2:point' } },
      ];

      click(map, { ctrlKey: true });
      expect(open).toHaveBeenCalledWith(`${window.location.origin}/c2c_ui/master/#/routes/2`, '_blank');
      window.history.replaceState(null, '', url);
      wrapper.unmount();
    });

    it('opens a new tab with Cmd or Shift too, not with Alt', async () => {
      const { wrapper, map } = await mountMap({ documents: [route, { ...route, document_id: 2 }] });
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      map.rendered = [
        { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:2:point' } },
      ];

      click(map, { metaKey: true });
      click(map, { shiftKey: true });
      expect(open).toHaveBeenCalledTimes(2);
      click(map, { altKey: true });
      expect(open).toHaveBeenCalledTimes(2);
      expect(push).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('opens a new tab on a middle click on the canvas, not on the controls', async () => {
      const { wrapper, map } = await mountMap({ documents: [route, { ...route, document_id: 2 }] });
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      map.rendered = [
        { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:2:point' } },
      ];
      const canvas = document.createElement('canvas');
      wrapper.find('.c2c-map-canvas').element.append(canvas);
      const auxclick = (target: Element, button: number) =>
        target.dispatchEvent(new MouseEvent('auxclick', { button, bubbles: true, cancelable: true }));

      auxclick(wrapper.find('.c2c-map-canvas').element, 1);
      auxclick(canvas, 2);
      expect(open).not.toHaveBeenCalled();
      expect(auxclick(canvas, 1)).toBe(false);
      expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/routes\/2$/), '_blank');
      expect(push).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('opens the document sheet on a tap, not the page, and ignores the click that follows', async () => {
      vi.useFakeTimers();
      const { wrapper, map } = await mountMap({ documents: [route, { ...route, document_id: 2 }] });
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      map.rendered = [
        { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:2:point' } },
      ];

      click(map, { pointerType: 'touch' });
      await vi.advanceTimersByTimeAsync(250);

      expect(push).not.toHaveBeenCalled();
      expect(wrapper.find('.document-sheet').exists()).toBe(true);
      expect(wrapper.find('.document-sheet').classes()).toContain('is-opening');
      await vi.advanceTimersByTimeAsync(500);
      expect(wrapper.find('.document-sheet').classes()).not.toContain('is-opening');
      // its point stays highlighted while the sheet is open
      expect(drawn(map).find((f) => f.properties?.key === 'documents:r:2:point')?.properties?.highlight).toBe(true);

      // a tap elsewhere closes it
      map.rendered = [];
      click(map, { pointerType: 'touch' });
      await vi.advanceTimersByTimeAsync(250);
      expect(wrapper.find('.document-sheet').exists()).toBe(false);
      expect(drawn(map).some((f) => f.properties?.highlight)).toBe(false);
      vi.useRealTimers();
      wrapper.unmount();
    });

    it('keeps the sheet below a low map when the page is touched to scroll it, closes it on a click elsewhere', async () => {
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        const { wrapper, map } = await mountMap({ documents: [route, { ...route, document_id: 2 }] });
        vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
        // the observer of the map: the sheet has its own after
        const resizeMap = resized;
        resizeMap(300, 300);
        map.rendered = [
          { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:2:point' } },
        ];
        click(map);
        await flushPromises();
        expect(wrapper.find('.document-sheet').classes()).toContain('is-below');

        // on a page that fills the window, nothing scrolls to it: docked at the bottom of the window
        document.body.classList.add('fills-window');
        resizeMap(301, 300);
        await flushPromises();
        expect(wrapper.find('.document-sheet').classes()).toContain('is-docked');
        expect(wrapper.find('.document-sheet').classes()).not.toContain('is-below');
        expect(
          wrapper.find<HTMLElement>('.document-sheet').element.style.getPropertyValue('--sheet-max-height')
        ).toMatch(/px$/);
        document.body.classList.remove('fills-window');
        resizeMap(300, 300);
        await flushPromises();
        expect(wrapper.find('.document-sheet').classes()).toContain('is-below');

        // a touch that scrolls the page sends pointerdown, not click
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        await flushPromises();
        expect(wrapper.find('.document-sheet').exists()).toBe(true);

        document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await flushPromises();
        expect(wrapper.find('.document-sheet').exists()).toBe(false);
        wrapper.unmount();
      } finally {
        vi.stubGlobal('ResizeObserver', observer);
      }
    });
    it('scrolls the page to the sheet at the bottom of a map that goes under the window', async () => {
      const { wrapper } = await mountMap({ documents: [] });
      const scrollBy = vi.spyOn(window, 'scrollBy').mockReturnValue(undefined);
      const rect = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ top: 200, bottom: window.innerHeight + 60 } as DOMRect);
      wrapper.vm.openSheet(route as never);
      await flushPromises();
      expect(wrapper.find('.document-sheet').classes()).not.toContain('is-below');
      // 60px out of sight, and the room kept under the sheet
      expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 72 }));
      rect.mockRestore();
      scrollBy.mockRestore();
      wrapper.unmount();
    });
    it('opens an outing of another site on its page there, in a new tab', async () => {
      const outing = {
        type: 'o',
        id: 'skitour:9',
        source: 'skitour',
        url: 'https://skitour.fr/sorties/9',
        title: 'Croix Van Botte',
        geometry: { geom: point(6.8, 45.9), quality: 'start' },
      };
      const { wrapper, map } = await mountMap({ documents: [route, outing] });
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      expect(drawnKeys(map)).toContain('documents:o:skitour:9:point');
      map.rendered = [
        {
          layer: { id: 'documents-icon' },
          geometry: { type: 'Point' },
          properties: { key: 'documents:o:skitour:9:point' },
        },
      ];

      click(map);

      expect(open).toHaveBeenCalledWith('https://skitour.fr/sorties/9', '_blank', 'noopener');
      expect(push).not.toHaveBeenCalled();
      wrapper.unmount();
    });
  });

  it('draws an outing of another site in the colour of its site, smaller and lighter when its place is rough', async () => {
    const outing = (id: string, quality: string, lon: number) => ({
      type: 'o',
      id,
      source: 'skitour',
      title: id,
      geometry: { geom: point(lon, 45.9), quality },
    });
    const track = { ...outing('skitour:1', 'start', 6.8), geometry: { geom_detail: line([6.8, 45.9], [6.9, 46]) } };
    const { wrapper, map } = await mountMap({
      documents: [outing('skitour:1', 'start', 6.8), outing('skitour:2', 'summit', 6.9), track],
    });
    const byKey = (key: string) => drawn(map).find((feature) => feature.properties!.key === key)!.properties!;

    expect(byKey('documents:o:skitour:1:point')).toMatchObject({ circleFill: '#1c5a8c', circleStroke: 'white' });
    // #1c5a8c at 55 % on white, and smaller
    expect(byKey('documents:o:skitour:2:point')).toMatchObject({ circleFill: '#82a4c0', circleStroke: 'white' });
    expect(byKey('documents:o:skitour:2:point').circleRadius as number).toBeLessThan(
      byKey('documents:o:skitour:1:point').circleRadius as number
    );
    // the track of the outing, its line, under the same id
    expect(byKey('documents:o:skitour:1:detail')).toMatchObject({ stroke: '#1c5a8c', casing: 'white' });
    wrapper.unmount();
  });

  describe('the tracks of the GPS files dropped', () => {
    const userTrack = {
      id: 'a',
      color: '#e6194b',
      geometry: {
        type: 'LineString',
        coordinates: [
          [6.8, 45.9],
          [6.81, 45.91],
        ],
      },
    };
    const userHit = { layer: { id: 'user-tracks-line' }, geometry: { type: 'LineString' }, properties: { id: 'a' } };

    it('draws them in their colour, the highlighted one marked, and fits a view on them', async () => {
      const { wrapper, map } = await mountMap({ userTracks: [userTrack], highlightedUserTracks: ['a'] });

      expect((map.data['user-tracks'] as FeatureCollection).features).toEqual([
        {
          type: 'Feature',
          geometry: userTrack.geometry,
          properties: { id: 'a', color: '#e6194b', highlighted: true },
        },
      ]);

      await wrapper.setProps({ highlightedUserTracks: [] });
      await flushPromises();
      expect((map.data['user-tracks'] as FeatureCollection).features[0].properties!.highlighted).toBe(false);

      const exposed = wrapper.vm as unknown as {
        fitLonLat(extent: number[], padding?: object): void;
        isMovedByUser(): boolean;
      };
      exposed.fitLonLat([6.8, 45.9, 6.81, 45.91]);
      expect(map.cameras.at(-1)).toMatchObject({ bounds: [6.8, 45.9, 6.81, 45.91], padding: 40, maxZoom: 15 });
      // the view the page chose stays: not fitted on the documents again after a resize
      expect(exposed.isMovedByUser()).toBe(true);
      // a padding by side: room for the labels written right of their points
      const padding = { top: 90, right: 110, bottom: 40, left: 60 };
      exposed.fitLonLat([6.8, 45.9, 6.81, 45.91], padding);
      expect(map.cameras.at(-1)).toMatchObject({ padding });
      wrapper.unmount();
    });

    it('tells the page the one hovered, then none, and the one clicked', async () => {
      const { wrapper, map } = await mountMap({ userTracks: [userTrack] });
      map.rendered = [userHit];

      map.fire('mousemove', { point: { x: 10, y: 10 }, originalEvent: { buttons: 0 } });
      map.fire('mousemove', { point: { x: 10, y: 10 }, originalEvent: { buttons: 0 } });
      map.rendered = [];
      map.fire('mousemove', { point: { x: 10, y: 10 }, originalEvent: { buttons: 0 } });
      map.rendered = [userHit];
      map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: {} });

      expect(wrapper.emitted('highlight-user-track')).toEqual([['a'], [null]]);
      expect(wrapper.emitted('user-track-clicked')).toEqual([['a']]);
      wrapper.unmount();
    });

    const swissArea = {
      featureId: 1,
      layerBodId: 'ch.bafu.wrz-wildruhezonen_portal',
      attributes: {},
      properties: {},
      geometry: { type: 'MultiPolygon' },
    };
    const biodivArea = {
      layer: { id: 'protection-fill' },
      geometry: { type: 'Polygon' },
      properties: { biodivData: JSON.stringify({ title: 'Réserve', kind: 'nature-reserve', period: [] }) },
    };
    it.each([
      ['a Swiss area', [userHit]],
      ['a sensitive area', [biodivArea, userHit]],
    ])('has the click over %s: no card', async (_, rendered) => {
      vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
      vi.mocked(respecterCestProtegerService.hasArea).mockResolvedValue(false);
      vi.mocked(respecterCestProtegerService.identify).mockResolvedValue({
        data: { results: [swissArea] },
      } as never);
      const { wrapper, map } = await mountMap({ userTracks: [userTrack], protectionAreasByDefault: true });
      vi.spyOn(map, 'queryRenderedFeatures').mockImplementation((_box, { layers }) =>
        rendered.filter((feature) => layers.includes(feature.layer.id))
      );

      map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: {} });
      await flushPromises();

      expect(wrapper.emitted('user-track-clicked')).toEqual([['a']]);
      expect(wrapper.find('.map-document-sheet').exists()).toBe(false);
      wrapper.unmount();
    });
  });

  it('names the points of a journey always, as on the signs of a line', async () => {
    const board = {
      document_id: 'itinevert-outbound-board-1',
      type: 'p',
      // with an elevation and a time, as the points of a track
      geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [...fromLonLat([5.715, 45.191]), 0, 0] }) },
      properties: { name: '07:01 T75', alwaysLabel: true, nonInteractive: true, color: '#FFFFFF' },
    };
    await mountMap({ documents: [route, board] });
    const labels = state.markers.filter((marker) => marker.added && !marker.removed);
    expect(labels.map((m) => m.element?.textContent)).toEqual(['07:01 T75']);
    // MapLibre refuses a position of 4 numbers: the label would not be drawn
    expect(labels[0].lngLat).toHaveLength(2);
  });

  it('draws a line of a journey in its colour on a wide white casing, its walks dashed', async () => {
    const section = (id: string, properties: object) => ({
      document_id: id,
      type: 'r',
      geometry: { geom: null, geom_detail: line([5.71, 45.19], [5.72, 45.2]) },
      properties: { nonInteractive: true, ...properties },
    });
    const { wrapper, map } = await mountMap({
      documents: [
        section('bus', { color: 'E07020', name: 'T75' }),
        section('walk', { color: '00008B', isWalking: true }),
      ],
    });
    const [bus, walk] = drawn(map);
    // wider than the tracks of the documents (2.5 on 4.5): it reads on the topographic maps, among the markers
    expect(bus.properties).toMatchObject({ casing: 'white', casingWidth: 8.5, stroke: '#E07020', strokeWidth: 4.5 });
    expect(bus.properties).not.toHaveProperty('dashed');
    expect(walk.properties).toMatchObject({ stroke: '#00008B', casingWidth: 8.5, dashed: true });
    wrapper.unmount();
  });

  it('highlights a stop with its name, then not', async () => {
    const stop = { document_id: 4, type: 's', stoparea_name: 'Gare', geometry: { geom: point(6.8, 45.9) } };
    const { wrapper, map } = await mountMap({ documents: [route, stop] });
    const exposed = wrapper.vm as unknown as { highlightStop(id: number): void; resetStopStyles(): void };

    exposed.highlightStop(4);
    await flushPromises();
    // the bus of the stops is green when highlighted, above the other points: their icons would be drawn on it
    expect(drawn(map)[1].properties).toMatchObject({ circleFill: '#4baf50', circleRadius: 20, highlight: true });
    expect(drawn(map)[0].properties).not.toHaveProperty('highlight');
    expect(
      state.markers.filter((marker) => marker.added && !marker.removed).map((m) => m.element?.textContent)
    ).toEqual(['Gare']);

    exposed.resetStopStyles();
    await flushPromises();
    expect(drawn(map)[1].properties).toMatchObject({ circleFill: '#337ab7', circleRadius: 15 });
    expect(drawn(map)[1].properties).not.toHaveProperty('highlight');
    wrapper.unmount();
  });

  it('updates the layer switcher selection, and the layers, when a layer is shown or hidden', async () => {
    const { wrapper, map } = await mountMap();
    const [baseLayers, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');

    expect(selectedTitles(wrapper).slice(0, 2)).toEqual(['OpenTopoMap', '']);

    await baseLayers.findAll(':scope > *')[2].trigger('click');
    expect(selectedTitles(wrapper)[0]).toBe('ESRI World Imagery');
    expect(map.layout['ESRI World Imagery'].visibility).toBe('visible');
    expect(map.layout.OpenTopoMap.visibility).toBe('none');

    await slopesLayers.findAll(':scope > *')[1].trigger('click');
    expect(selectedTitles(wrapper)[1]).toBe('IGN Slopes');
    expect(map.layout['IGN Slopes'].visibility).toBe('visible');

    await slopesLayers.findAll(':scope > *')[1].trigger('click');
    expect(selectedTitles(wrapper)[1]).toBe('');
    wrapper.unmount();
  });

  it('is dark where a tile is missing on the dark theme, and follows a change of theme', async () => {
    const { wrapper, map } = await mountMap();
    const appSettings = useAppSettingsStore();
    expect(map.paint.background['background-color']).toBe('white');
    appSettings.setTheme('dark');
    await flushPromises();
    expect(map.paint.background['background-color']).toBe('#3a3a3a');
    appSettings.setTheme('light');
    await flushPromises();
    expect(map.paint.background['background-color']).toBe('white');
    wrapper.unmount();
  });

  it('leaves the layers alone when the theme changes before the style is loaded', async () => {
    const fire = FakeMap.prototype.fire;
    const held = vi.spyOn(FakeMap.prototype, 'fire').mockImplementation(function (this: FakeMap, type, event) {
      if (type !== 'load') fire.call(this, type, event);
    });
    const { wrapper, map } = await mountMap();
    // MapLibre throws until its style is loaded
    const setLayoutProperty = vi.spyOn(map, 'setLayoutProperty');
    useAppSettingsStore().setTheme('dark');
    await flushPromises();
    expect(setLayoutProperty).not.toHaveBeenCalled();

    held.mockRestore();
    map.fire('load');
    await flushPromises();
    expect(map.paint.background['background-color']).toBe('#3a3a3a');
    useAppSettingsStore().setTheme('light');
    wrapper.unmount();
  });

  describe('the grey map', () => {
    const FORCE_GREY = 'map.force_grey_with_slopes';
    const forced = () => {
      const copy = JSON.parse(window.localStorage.getItem('SyncedPreferences.preferences') ?? '{}').visitor;
      return copy?.entries?.[FORCE_GREY]?.v;
    };
    const baseButtons = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      wrapper.findAll('.ol-control-layer-switcher .layer-group')[0].findAll(':scope > .layer-button');
    const toggle = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) => wrapper.find('.grey-map-toggle input');

    beforeEach(() => window.localStorage.clear());
    afterEach(() => window.localStorage.clear());

    // LayerRow itself, not the stub of the other specs: a name of MapLayerPanel must not take its place
    it('has the tiles of the base layers in their row', async () => {
      const { wrapper } = await mount({}, C2cMap, '/', { LayerRow: false });
      await flushPromises();
      expect(wrapper.findAll('.layer-row .layer-button').length).toBeGreaterThan(1);
      wrapper.unmount();
    });

    it('has its toggle in the base layer section, shown with no slopes, and unticked', async () => {
      const { wrapper, map } = await mountMap();
      expect(wrapper.find('.grey-map-header').text()).toContain('Base layer');
      expect((toggle(wrapper).element as HTMLInputElement).checked).toBe(false);
      expect(map.layout['grey-map'].visibility).toBe('none');
      expect(baseButtons(wrapper).some((button) => button.classes('grey'))).toBe(false);
      wrapper.unmount();
    });

    it('greys the base map under the slopes, with the thumbnails of the base layers, unless turned off', async () => {
      const { wrapper, map } = await mountMap();
      const [, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
      // a national slope layer
      await slopesLayers.findAll(':scope > *')[1].trigger('click');
      expect(map.layout['grey-map'].visibility).toBe('visible');
      expect((toggle(wrapper).element as HTMLInputElement).checked).toBe(true);
      expect(baseButtons(wrapper).every((button) => button.classes('grey'))).toBe(true);
      // the slopes are not greyed
      expect(slopesLayers.findAll(':scope > .grey')).toHaveLength(0);

      // turned off with slopes shown: the setting of the account
      await toggle(wrapper).setValue(false);
      expect(forced()).toBe(false);
      expect(map.layout['grey-map'].visibility).toBe('none');
      expect(baseButtons(wrapper).some((button) => button.classes('grey'))).toBe(false);
      await toggle(wrapper).setValue(true);
      expect(forced()).toBe(true);
      expect(map.layout['grey-map'].visibility).toBe('visible');
      wrapper.unmount();
    });

    it('greys the map under the expert slopes from their minimum zoom, with their legend', async () => {
      state.zoom = 10;
      const below = await mountMap();
      await below.wrapper
        .findAll('.ol-control-layer-switcher .layer-group')[1]
        .findAll(':scope > *')[0]
        .trigger('click');
      expect(below.map.layout['Expert slopes'].visibility).toBe('visible');
      expect(below.map.layout['grey-map'].visibility).toBe('none');
      below.wrapper.unmount();

      state.zoom = 11;
      const above = await mountMap();
      await above.wrapper
        .findAll('.ol-control-layer-switcher .layer-group')[1]
        .findAll(':scope > *')[0]
        .trigger('click');
      expect(above.map.layout['grey-map'].visibility).toBe('visible');
      expect(above.wrapper.find('.c2c-map-slopes-legend').exists()).toBe(true);
      above.wrapper.unmount();
    });

    it('shows one slope layer at a time, with its legend bar', async () => {
      const { wrapper } = await mountMap();
      const legend = wrapper.find('.c2c-map-slopes-legend');
      const bars = () => legend.findAll('.c2c-map-slopes-ramp').map((bar) => bar.attributes('aria-label'));
      const buttons = () => wrapper.findAll('.ol-control-layer-switcher .layer-group')[1].findAll(':scope > *');
      expect(bars()).toEqual([]);
      await buttons()[2].trigger('click');
      expect(bars()).toEqual(['SwissTopo Slopes']);
      await buttons()[1].trigger('click');
      expect(bars()).toEqual(['IGN Slopes']);
      expect(selectedTitles(wrapper)).not.toContain('SwissTopo Slopes');
      // a click on the layer shown turns it off
      await buttons()[1].trigger('click');
      expect(bars()).toEqual([]);
      wrapper.unmount();
    });

    it('offers to edit the map of OpenStreetMap in its credits, not as a button', async () => {
      const { wrapper } = await mountMap();
      const link = wrapper.find('.c2c-map-controls-above .ol-attribution a[href*="openstreetmap.org/#map="]');
      expect(link.exists()).toBe(true);
      expect(wrapper.find('.ol-control-edit-map').exists()).toBe(false);
      wrapper.unmount();
    });

    it('reads the live zoom when the box is changed, not that of the last move', async () => {
      state.zoom = 10;
      const { wrapper, map } = await mountMap();
      await wrapper.findAll('.ol-control-layer-switcher .layer-group')[1].findAll(':scope > *')[0].trigger('click');
      // zooming in: the expert slopes appear at 11, before the move ends
      map.zoom = 11;
      await toggle(wrapper).setValue(true);
      expect(forced()).toBe(true);
      wrapper.unmount();
    });

    it('greys this page only when ticked with no slopes, and keeps it when slopes come', async () => {
      const { wrapper, map } = await mountMap();
      await toggle(wrapper).setValue(true);
      expect(forced()).toBeUndefined();
      expect(map.layout['grey-map'].visibility).toBe('visible');
      expect(baseButtons(wrapper).every((button) => button.classes('grey'))).toBe(true);
      await toggle(wrapper).setValue(false);
      expect(map.layout['grey-map'].visibility).toBe('none');

      // unticked here, it stays so when slopes are shown, until the box is touched with them shown
      const [, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
      await slopesLayers.findAll(':scope > *')[1].trigger('click');
      expect(map.layout['grey-map'].visibility).toBe('none');
      await toggle(wrapper).setValue(true);
      expect(forced()).toBe(true);
      expect(map.layout['grey-map'].visibility).toBe('visible');
      wrapper.unmount();
    });

    it('follows the setting of the account, on every map, /map included, and is lost with the page', async () => {
      const { wrapper: first } = await mountMap();
      await first.findAll('.ol-control-layer-switcher .layer-group')[1].findAll(':scope > *')[1].trigger('click');
      await toggle(first).setValue(false);
      first.unmount();

      for (const props of [{ rememberSettings: true }, { syncUrl: true }]) {
        const page = await mountMap(props);
        await page.wrapper
          .findAll('.ol-control-layer-switcher .layer-group')[1]
          .findAll(':scope > *')[1]
          .trigger('click');
        expect(page.map.layout['grey-map'].visibility).toBe('none');
        expect((toggle(page.wrapper).element as HTMLInputElement).checked).toBe(false);
        page.wrapper.unmount();
      }

      // a page-only grey is not kept
      await toggle((await mountMap()).wrapper).setValue(true);
      const again = await mountMap();
      expect((toggle(again.wrapper).element as HTMLInputElement).checked).toBe(false);
      again.wrapper.unmount();
    });
  });

  it('without a network, keeps the base layer at best effort, says so, and offers only what works', async () => {
    const { wrapper, map } = await mountMap({ show3d: true, showRecenterOn: true });
    const [baseLayers, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
    await baseLayers.findAll(':scope > *')[4].trigger('click');
    await slopesLayers.findAll(':scope > *')[1].trigger('click');
    expect(map.layout['IGN maps'].visibility).toBe('visible');
    expect(wrapper.find('.ol-control-3d').exists()).toBe(true);
    expect(wrapper.find('.c2c-map-offline-chip').exists()).toBe(false);

    const offline = useOfflineStore();
    offline.online = false;
    await flushPromises();

    // the tiles in memory: no topo saved offline, nothing under it
    expect(map.layout['IGN maps'].visibility).toBe('visible');
    expect(map.layout.OpenTopoMap.visibility).toBe('none');
    expect(map.layout['IGN Slopes'].visibility).toBe('none');
    expect(wrapper.find('.c2c-map-offline-chip').text()).toContain('Offline');
    expect(wrapper.find('.c2c-map-offline-status').text()).toContain('IGN maps: only the areas already seen');
    expect(wrapper.find('.ol-control-3d').exists()).toBe(false);
    expect(wrapper.find('.ol-control-recenter-on').isVisible()).toBe(false);
    // one base layer to choose, no slopes
    expect(selectedTitles(wrapper)).toEqual(['IGN maps']);

    // the network back: the slopes again, the tiles that failed asked again
    offline.online = true;
    await flushPromises();
    expect(map.layout['IGN maps'].visibility).toBe('visible');
    expect(map.layout['IGN Slopes'].visibility).toBe('visible');
    expect(map.reloaded).toEqual(['IGN maps', 'IGN maps detail']);
    expect(wrapper.find('.c2c-map-offline-chip').exists()).toBe(false);
    wrapper.unmount();
  });

  const frenchRoute = { ...route, areas: [{ document_id: 14274 }] };
  const savedRoute = (layers: Record<string, number>) => ({
    type: 'route',
    id: 1,
    lang: 'fr',
    data: {},
    title: 'Arête',
    folderId: null,
    mode: 'offline' as const,
    savedAt: 0,
    downloadedAt: Date.now(),
    assets: { done: true, failed: 0, layers },
  });

  it('without a network, shows the downloaded OpenTopoMap under the base layer, which can be shown alone', async () => {
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { layer: 'ign' } }));
    const { wrapper, map } = await mountMap({ documents: [frenchRoute], rememberSettings: true }, '/routes/1');
    expect(map.layout['IGN maps'].visibility).toBe('visible');
    const stored = window.localStorage.getItem('DocumentMap.preferences');
    const offline = useOfflineStore();
    offline.savedDocs = [savedRoute({ OpenTopoMap: 15 })];
    offline.online = false;
    await flushPromises();

    expect(map.layout['IGN maps'].visibility).toBe('visible');
    expect(map.layout.OpenTopoMap.visibility).toBe('visible');
    const status = wrapper.findAll('.c2c-map-offline-status p').map((line) => line.text());
    expect(status).toEqual(['IGN maps: only the areas already seen', 'OpenTopoMap: downloaded, shown underneath']);

    // OpenTopoMap alone, for now only
    const [baseButtons] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
    expect(baseButtons.findAll(':scope > *').map((button) => button.text())).toEqual(['OpenTopoMap', 'IGN maps']);
    await baseButtons.findAll(':scope > *')[0].trigger('click');
    expect(map.layout['IGN maps'].visibility).toBe('none');
    expect(map.layout.OpenTopoMap.visibility).toBe('visible');
    expect(selectedTitles(wrapper)[0]).toBe('OpenTopoMap');
    expect(wrapper.find('.c2c-map-offline-status').text()).toContain('OpenTopoMap: downloaded');
    expect(window.localStorage.getItem('DocumentMap.preferences')).toBe(stored);

    offline.online = true;
    await flushPromises();
    expect(map.layout['IGN maps'].visibility).toBe('visible');
    expect(map.layout.OpenTopoMap.visibility).toBe('none');
    wrapper.unmount();
    window.localStorage.removeItem('DocumentMap.preferences');
  });

  it('opened without a network, shows the downloaded layer instead of the base layer, and says so', async () => {
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { layer: 'ign' } }));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { wrapper, map } = await mountMap({ documents: [frenchRoute], rememberSettings: true }, '/routes/1');
    useOfflineStore().savedDocs = [savedRoute({ OpenTopoMap: 15 })];
    await flushPromises();

    expect(map.layout['IGN maps'].visibility).toBe('none');
    expect(map.layout.OpenTopoMap.visibility).toBe('visible');
    expect(selectedTitles(wrapper)[0]).toBe('OpenTopoMap');
    const status = wrapper.findAll('.c2c-map-offline-status p').map((line) => line.text());
    expect(status).toEqual(['IGN maps: not available offline', 'OpenTopoMap: downloaded, shown instead']);
    wrapper.unmount();
    window.localStorage.removeItem('DocumentMap.preferences');
  });

  it('without a network, offers the layers downloaded with the topo shown', async () => {
    // the layers chosen: SwissTopo and its slopes, kept on the device
    window.localStorage.setItem(
      'DocumentMap.preferences',
      JSON.stringify({ settings: { layer: 'swiss', slopes: 'swiss' } })
    );
    const { wrapper, map } = await mountMap(
      { documents: [{ ...route, areas: [{ document_id: 14067 }] }], rememberSettings: true },
      '/routes/1'
    );
    const offline = useOfflineStore();
    // the route saved offline with SwissTopo and its slopes (offline-assets.ts)
    offline.savedDocs = [savedRoute({ OpenTopoMap: 15, SwissTopo: 16, 'SwissTopo Slopes': 15 })];
    offline.online = false;
    await flushPromises();

    expect(map.layout.SwissTopo.visibility).toBe('visible');
    expect(map.layout['SwissTopo Slopes'].visibility).toBe('visible');
    // the IGN slopes were not downloaded
    expect(map.layout['IGN Slopes'].visibility).toBe('none');
    expect(wrapper.find('.c2c-map-offline-status').text()).toContain('SwissTopo: downloaded');
    const [baseButtons, slopeButtons] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
    expect(baseButtons.findAll(':scope > *').map((button) => button.text())).toEqual(['OpenTopoMap', 'SwissTopo']);
    expect(slopeButtons.findAll(':scope > *').map((button) => button.text())).toEqual(['SwissTopo Slopes']);
    wrapper.unmount();
    window.localStorage.removeItem('DocumentMap.preferences');
  });

  it('shows the point under the cursor of the elevation profile', async () => {
    const { wrapper, map } = await mountMap({ documents: [route] });

    bus.emit('elevation_profile', { action: 'cursor_move', coord: fromLonLat([6.8, 45.9]) });
    expect(map.data.profile).toMatchObject({ type: 'Point' });

    bus.emit('elevation_profile', { action: 'cursor_end' });
    expect(map.data.profile).toEqual({ type: 'FeatureCollection', features: [] });

    wrapper.unmount();
    bus.emit('elevation_profile', { action: 'cursor_move', coord: fromLonLat([6.8, 45.9]) });
  });

  describe('the times of the track of an outing', () => {
    // up 1000 m from a car park at 8:00 (UTC+2) to a summit at 11:00, back at 13:00; a point every 100 m
    const START = Date.UTC(2026, 7, 14, 6) / 1000;
    const coordinates = Array.from({ length: 61 }, (_, i) => {
      const k = i <= 30 ? i : 60 - i;
      const minutes = i <= 30 ? i * 6 : 180 + (i - 30) * 4;
      return [...fromLonLat([6.8 + k * 0.0013, 45.9]), 1000 + (k * 1000) / 30, START + minutes * 60];
    });
    const outing = {
      document_id: 5,
      type: 'o',
      geometry: { geom: point(6.8, 45.9), geom_detail: JSON.stringify({ type: 'LineString', coordinates }) },
    };
    const labels = () =>
      state.markers
        .filter((marker) => marker.added && !marker.removed && marker.element?.classList.contains('track-time'))
        .map((marker) => marker.element!.querySelector('.track-time-label')!.textContent);
    let timezone: string | undefined;
    beforeEach(() => {
      timezone = process.env.TZ;
      process.env.TZ = 'Europe/Paris';
    });
    afterEach(() => {
      process.env.TZ = timezone;
      if (timezone === undefined) delete process.env.TZ;
    });

    it('labels the start and end at the same car park once, and the summit, with their callouts', async () => {
      const { wrapper } = await mountMap({ documents: [outing] });
      await vi.waitFor(() => expect(labels()).toEqual(['08:00 · 13:00', '11:00']));

      const summit = state.markers.find((marker) => marker.element?.textContent?.includes('High point'))!.element!;
      expect(summit.querySelector('.track-time-callout')!.textContent).toBe(
        'High point11:00 (Duration 3:00)Elevation 2000\u00a0m'
      );
      // a click keeps the callout open, until another one
      summit.click();
      expect(summit.classList.contains('is-open')).toBe(true);
      summit.click();
      expect(summit.classList.contains('is-open')).toBe(false);
      wrapper.unmount();
    });

    it('tells the elevation profile the point of a label hovered', async () => {
      const { wrapper } = await mountMap({ documents: [outing] });
      await vi.waitFor(() => expect(labels()).toHaveLength(2));
      const events: unknown[] = [];
      bus.on('map_track_cursor', (event) => events.push(event));

      const summit = state.markers.find((marker) => marker.element?.textContent?.includes('High point'))!.element!;
      summit.dispatchEvent(new MouseEvent('mouseenter'));
      summit.dispatchEvent(new MouseEvent('mouseleave'));

      expect(events).toEqual([
        { action: 'move', coord: coordinates[30].slice(0, 2), time: START + 180 * 60 },
        { action: 'end' },
      ]);
      bus.all.delete('map_track_cursor');
      wrapper.unmount();
    });

    it('tells the elevation profile where the pointer is on the track', async () => {
      const { wrapper, map } = await mountMap({ documents: [outing] });
      const events: unknown[] = [];
      bus.on('map_track_cursor', (event) => events.push(event));
      const move = () =>
        map.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: 6.81, lat: 45.9 }, originalEvent: {} });
      map.rendered = [
        {
          layer: { id: 'documents-stroke' },
          geometry: { type: 'LineString' },
          properties: { key: 'documents:o:5:detail' },
        },
      ];

      move();
      map.rendered = [];
      move();

      expect(events).toEqual([{ action: 'move', coord: fromLonLat([6.81, 45.9]) }, { action: 'end' }]);
      bus.all.delete('map_track_cursor');
      wrapper.unmount();
    });

    it('draws the point of the elevation profile red while the track is hovered (red)', async () => {
      const { wrapper, map } = await mountMap({ documents: [outing] });
      const move = () =>
        map.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: 6.81, lat: 45.9 }, originalEvent: {} });
      map.rendered = [
        {
          layer: { id: 'documents-stroke' },
          geometry: { type: 'LineString' },
          properties: { key: 'documents:o:5:detail' },
        },
      ];

      move();
      await flushPromises();
      expect(map.paint.profile['circle-color']).toBe('red');

      map.rendered = [];
      move();
      await flushPromises();
      expect(map.paint.profile['circle-color']).toBe('yellow');
      wrapper.unmount();
    });

    it('shows a crosshair on the track of the outing, not to hide its point, and a pointer on what a click opens', async () => {
      const summit = waypoint(3, 'summit', 6.82);
      const { wrapper, map } = await mountMap({
        documents: [{ ...outing, associations: { waypoints: [summit] } }],
      });
      const move = () =>
        map.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: 6.81, lat: 45.9 }, originalEvent: {} });
      const cursor = () => wrapper.classes().find((name) => name.startsWith('c2c-map--cursor-')) ?? null;

      map.rendered = [
        {
          layer: { id: 'documents-stroke' },
          geometry: { type: 'LineString' },
          properties: { key: 'documents:o:5:detail' },
        },
      ];
      move();
      await flushPromises();
      expect(cursor()).toBe('c2c-map--cursor-crosshair');

      map.rendered = [
        { layer: { id: 'waypoints-icon' }, geometry: { type: 'Point' }, properties: { key: 'waypoints:w:3:point' } },
      ];
      move();
      await flushPromises();
      expect(cursor()).toBe('c2c-map--cursor-pointer');

      map.rendered = [];
      move();
      await flushPromises();
      expect(cursor()).toBeNull();
      wrapper.unmount();
    });

    it('labels nothing for a track without times, nor in a list', async () => {
      const untimed = {
        ...outing,
        geometry: {
          ...outing.geometry,
          geom_detail: JSON.stringify({ type: 'LineString', coordinates: coordinates.map((c) => c.slice(0, 3)) }),
        },
      };
      const first = await mountMap({ documents: [untimed] });
      const second = await mountMap({ documents: [outing, { ...outing, document_id: 6 }] });
      await flushPromises();

      expect(labels()).toEqual([]);
      first.wrapper.unmount();
      second.wrapper.unmount();
    });
  });

  it('shows the density of the Outings overlay, and turns the overlays off when the API does (503)', async () => {
    const heatmap = vi
      .spyOn(c2c, 'getOutingsHeatmap')
      .mockResolvedValueOnce({ data: { buckets: [{ x: 750000, y: 5760000, count: 3 }] } } as never)
      .mockRejectedValueOnce({ response: { status: 503 } });
    const { wrapper, map } = await mountMap();
    const outings = () =>
      wrapper.findAll('.layer-button, .overlay-chip').filter((button) => button.text() === 'Outings');

    await outings()[0].trigger('click');
    await flushPromises();
    expect(heatmap).toHaveBeenCalledTimes(1);
    expect(map.layout['heatmap-outing'].visibility).toBe('visible');
    expect((map.data['heatmap-outing'] as FeatureCollection).features).toHaveLength(1);

    map.zoom = 5;
    map.extent = [0, 40, 10, 50];
    map.fire('moveend');
    await new Promise((resolve) => setTimeout(resolve, 500));
    await flushPromises();
    expect(outings()).toHaveLength(0);
    expect(map.layout['heatmap-outing'].visibility).toBe('none');
    wrapper.unmount();
  });

  describe('the tracks of the partner outings, in the Outings overlay', () => {
    const hike = {
      document_id: 1,
      type: 'o',
      title: 'Hike',
      geometry: { geom_detail: line([6.8, 45.9], [6.81, 45.91]) },
    };
    const partner = (source: string, id: number) => ({
      id: `${source}:${id}`,
      source,
      url: `https://${source}.example/${id}`,
      type: 'o',
      title: `Partner ${id}`,
      date_end: '2024-01-03',
      geometry: { geom_detail: line([6.82, 45.9], [6.83, 45.91]) },
    });
    const outingsChip = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      wrapper.findAll('.overlay-chip').find((chip) => chip.find('.overlay-chip-title').text() === 'Outings')!;
    const show = async (props: Record<string, unknown> = {}, path = '/') => {
      const getTracks = vi.spyOn(c2c, 'getOutingsTracks').mockImplementation((async (
        params: Record<string, unknown>
      ) => ({
        data: {
          documents: params.partners ? [hike, partner('skitour', 2), partner('gulliver', 3)] : [hike],
          truncated: false,
        },
      })) as never);
      vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
      const mounted = await mountMap(props, path);
      mounted.map.zoom = 15;
      // a link can have it on already
      if (!outingsChip(mounted.wrapper).classes().includes('selected'))
        await outingsChip(mounted.wrapper).trigger('click');
      else mounted.map.fire('moveend');
      await new Promise((resolve) => setTimeout(resolve, 500));
      await flushPromises();
      return { ...mounted, getTracks };
    };
    const option = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      outingsChip(wrapper).find('.overlay-chip-settings input[type=checkbox]');
    const features = (map: FakeMap) => (map.data['tracks-outing'] as FeatureCollection).features;
    const queryOf = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      (wrapper.vm as unknown as { $route: { query: Record<string, string> } }).$route.query;

    it('are off by default: the option is behind the gear of the overlay, and the API is not asked', async () => {
      const { wrapper, map, getTracks } = await show();

      expect(getTracks).toHaveBeenCalledTimes(1);
      expect(getTracks.mock.calls[0][0]).not.toHaveProperty('partners');
      expect(option(wrapper).exists()).toBe(false);
      expect(outingsChip(wrapper).find('.overlay-chip-config').exists()).toBe(true);
      // only the outings overlay has the option
      expect(
        wrapper.findAll('.overlay-chip-config').filter((gear) => gear.element.closest('.overlay-chip'))
      ).toHaveLength(1);
      expect(features(map)).toHaveLength(1);
      expect(wrapper.find('.ol-attribution').text()).not.toContain('contributors');
      wrapper.unmount();
    });

    it('are asked with partners=1 once the option is checked, drawn by source, and credited', async () => {
      const { wrapper, map, getTracks } = await show({ syncUrl: true });
      await outingsChip(wrapper).find('.overlay-chip-config').trigger('click');

      await option(wrapper).setValue(true);
      await flushPromises();

      expect(getTracks).toHaveBeenCalledTimes(2);
      expect(getTracks.mock.calls[1][0]).toMatchObject({ partners: 1 });
      expect(features(map).map((feature) => feature.properties)).toEqual([
        { key: 'track:outing:1' },
        { key: 'track:outing:skitour:2', source: 'skitour' },
        { key: 'track:outing:gulliver:3', source: 'gulliver' },
      ]);
      expect(wrapper.find('.ol-attribution').text()).toContain('gulliver, skitour contributors');
      expect(queryOf(wrapper).overlays).toBe('outing,partners');

      // unchecked: the tracks of c2c only, and no credit
      await option(wrapper).setValue(false);
      await flushPromises();
      expect(getTracks.mock.calls[2][0]).not.toHaveProperty('partners');
      expect(features(map)).toHaveLength(1);
      expect(wrapper.find('.ol-attribution').text()).not.toContain('contributors');
      expect(queryOf(wrapper).overlays).toBe('outing');
      wrapper.unmount();
    });

    it('are asked from the start by a link with the token, and not by the heatmap', async () => {
      const { wrapper, map, getTracks } = await show({ syncUrl: true }, '/?overlays=outing,partners');

      expect(getTracks.mock.calls[0][0]).toMatchObject({ partners: 1 });
      expect(features(map)).toHaveLength(3);
      await outingsChip(wrapper).find('.overlay-chip-config').trigger('click');
      expect((option(wrapper).element as HTMLInputElement).checked).toBe(true);

      // too many tracks: the density, of c2c
      const heatmap = vi.spyOn(c2c, 'getOutingsHeatmap');
      getTracks.mockResolvedValue({ data: { documents: [], truncated: true } } as never);
      map.extent = [0, 40, 10, 50];
      map.fire('moveend');
      await new Promise((resolve) => setTimeout(resolve, 500));
      await flushPromises();
      expect(heatmap.mock.calls.at(-1)![0]).not.toHaveProperty('partners');
      expect(wrapper.find('.ol-attribution').text()).not.toContain('contributors');
      wrapper.unmount();
    });

    it('are not in the lists of the pages, which are of the documents of c2c', async () => {
      const { wrapper } = await show({ syncUrl: true }, '/?overlays=outing,partners');

      expect(wrapper.emitted('overlay-tracks')!.at(-1)).toEqual([[hike]]);
      wrapper.unmount();
    });

    it('open the page of the partner in the panel of the tracks, not a document of c2c', async () => {
      const { wrapper, map } = await show({ syncUrl: true }, '/?overlays=outing,partners');
      map.rendered = [
        {
          layer: { id: 'tracks-outing-line' },
          geometry: { type: 'LineString' },
          properties: { key: 'track:outing:1' },
        },
        {
          layer: { id: 'tracks-outing-line' },
          geometry: { type: 'LineString' },
          properties: { key: 'track:outing:skitour:2', source: 'skitour' },
        },
      ];

      map.fire('click', {
        point: { x: 10, y: 10 },
        lngLat: { lng: 6.8, lat: 45.9 },
        originalEvent: { pointerType: 'mouse' },
      });
      await flushPromises();

      const links = wrapper.findAll('.ol-track-panel li a');
      expect(links.map((link) => [link.text(), link.attributes('href')])).toEqual([
        ['Partner 2', 'https://skitour.example/2'],
        ['Hike', '/outings/1'],
      ]);
      expect(links[0].attributes('target')).toBe('_blank');

      // Escape goes back from the sheet of a track to the list, then closes the list
      vi.spyOn(c2c.outing as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      const escape = async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        await flushPromises();
      };
      await links[1].trigger('click');
      await flushPromises();
      expect(wrapper.find('.document-sheet:not(.ol-track-panel)').exists()).toBe(true);
      await escape();
      expect(wrapper.find('.document-sheet:not(.ol-track-panel)').exists()).toBe(false);
      expect(wrapper.find('.ol-track-panel').isVisible()).toBe(true);
      expect(wrapper.findAll('.ol-track-panel li a')).toHaveLength(2);
      await escape();
      expect(wrapper.findAll('.ol-track-panel li a')).toHaveLength(0);
      wrapper.unmount();
    });
  });

  describe('a click on the density of an overlay', () => {
    const outingLine = line([6.8, 45.9], [6.81, 45.91]);
    const recentOuting = (title: string) => ({
      document_id: 1,
      type: 'o',
      title,
      geometry: { geom_detail: outingLine },
    });
    const mockLookups = (recent: (calls: number) => unknown) => {
      let calls = 0;
      vi.spyOn(c2c, 'getOutingsTracks').mockImplementation(((params: Record<string, unknown>) => {
        // too many tracks to draw them: the density
        if (!params.recent) return Promise.resolve({ data: { documents: [], truncated: true } });
        return recent(++calls);
      }) as never);
      vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
    };
    const showDensity = async (props: Record<string, unknown> = {}, path = '/') => {
      const mounted = await mountMap(props, path);
      mounted.map.zoom = 15;
      await mounted.wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((button) => button.text() === 'Outings')!
        .trigger('click');
      await flushPromises();
      expect(mounted.map.layout['heatmap-outing'].visibility).toBe('visible');
      return mounted;
    };
    const clickAt = (map: FakeMap) =>
      map.fire('click', {
        point: { x: 10, y: 10 },
        lngLat: { lng: 6.8, lat: 45.9 },
        originalEvent: { pointerType: 'mouse' },
      });

    it('lists the most recent documents, and says how many there are', async () => {
      mockLookups(() =>
        Promise.resolve({
          data: { documents: [recentOuting('Recent hike')], truncated: true, count: 412, count_capped: false },
        })
      );
      const { wrapper, map } = await showDensity();

      clickAt(map);
      await flushPromises();

      const panel = wrapper.find('.ol-track-panel');
      expect(panel.text()).toContain('Recent hike');
      expect(panel.text()).toContain('Only the most recent ones are listed');
      expect(panel.text()).toContain('(412)');
      wrapper.unmount();
    });

    it('lists nothing when the only recent document is the one of the page', async () => {
      mockLookups(() => Promise.resolve({ data: { documents: [recentOuting('This one')], truncated: false } }));
      const { wrapper, map } = await showDensity({ documents: [{ ...recentOuting('This one'), geometry: null }] });

      clickAt(map);
      await flushPromises();

      expect(wrapper.find('.ol-track-panel').exists()).toBe(false);
      wrapper.unmount();
    });

    it('says that there are more when the count is capped, and nothing when the API does not know', async () => {
      mockLookups((call) =>
        Promise.resolve({
          data:
            call === 1
              ? { documents: [recentOuting('Capped')], truncated: true, count: 1000, count_capped: true }
              : { documents: [recentOuting('Unknown')], truncated: true },
        })
      );
      const { wrapper, map } = await showDensity();

      clickAt(map);
      await flushPromises();
      expect(wrapper.find('.ol-track-panel').text()).toContain('(1000+)');

      clickAt(map);
      await flushPromises();
      expect(wrapper.find('.ol-track-panel').text()).toContain('Unknown');
      expect(wrapper.find('.ol-track-panel').text()).not.toMatch(/\(\d+\+?\)/);
      wrapper.unmount();
    });

    it('keeps the last click: the answer of an older one does not replace it', async () => {
      let releaseOld: () => void = () => undefined;
      mockLookups((call) =>
        call === 1
          ? // the first lookup is slow, the second one is fast
            new Promise((resolve) => {
              releaseOld = () => resolve({ data: { documents: [recentOuting('Old')], truncated: true } });
            })
          : Promise.resolve({ data: { documents: [recentOuting('New')], truncated: true } })
      );
      const { wrapper, map } = await showDensity();

      clickAt(map);
      clickAt(map);
      await flushPromises();
      releaseOld();
      await flushPromises();

      expect(wrapper.find('.ol-track-panel').text()).toContain('New');
      expect(wrapper.find('.ol-track-panel').text()).not.toContain('Old');
      wrapper.unmount();
    });

    it('lists them under the airspaces of the same click, in one sheet', async () => {
      let answer: () => void = () => undefined;
      mockLookups(
        () =>
          new Promise((resolve) => {
            answer = () => resolve({ data: { documents: [recentOuting('Recent hike')], truncated: true } });
          })
      );
      const { wrapper, map } = await showDensity({ documents: [], airspacesOverlay: true });
      useYetixStore().setShowAirspaces(true, false);
      const airspace = {
        layer: { id: 'airspaces-fill' },
        geometry: { type: 'Polygon' },
        properties: { openaip_id: 'ctr', name: 'CTR Annecy', type: 4 },
      };
      vi.spyOn(map, 'queryRenderedFeatures').mockImplementation((_box, { layers }) =>
        layers.includes('airspaces-fill') ? [airspace] : []
      );
      await flushPromises();
      const sheets = () => wrapper.findAll('.map-document-sheet');

      // the airspaces are known at once, the tracks later
      clickAt(map);
      await flushPromises();
      expect(sheets()).toHaveLength(1);
      expect(sheets()[0].text()).not.toContain('Tracks here');
      answer();
      await flushPromises();
      expect(sheets()).toHaveLength(1);
      expect(sheets()[0].text()).toContain('CTR Annecy');
      expect(sheets()[0].text()).toContain('Recent hike');
      expect(sheets()[0].find('.track-panel-link').text()).toBe('Tracks here (1)');

      // the airspaces hidden: the tracks stay
      useYetixStore().setShowAirspaces(false, false);
      await flushPromises();
      expect(sheets()).toHaveLength(1);
      expect(sheets()[0].find('h2').text()).toBe('Tracks here');
      expect(sheets()[0].text()).not.toContain('CTR Annecy');

      // closed before the tracks come: they do not open it again
      useYetixStore().setShowAirspaces(true, false);
      await flushPromises();
      clickAt(map);
      await flushPromises();
      expect(sheets()).toHaveLength(1);
      await sheets()[0].find('button[aria-label="Close"]').trigger('click');
      answer();
      await flushPromises();
      expect(sheets()).toHaveLength(0);
      useYetixStore().setShowAirspaces(false, false);
      wrapper.unmount();
    });

    it('goes on to identify the protection areas under the click', async () => {
      mockLookups(() => Promise.resolve({ data: { documents: [recentOuting('Recent hike')], truncated: true } }));
      vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
      vi.mocked(respecterCestProtegerService.hasArea).mockResolvedValue(false);
      const identify = vi
        .mocked(respecterCestProtegerService.identify)
        .mockResolvedValue({ data: { results: [] } } as never);
      const { wrapper, map } = await showDensity({ syncUrl: true }, '/?protection=1');

      clickAt(map);
      await flushPromises();

      expect(wrapper.find('.ol-track-panel').text()).toContain('Recent hike');
      expect(identify).toHaveBeenCalledTimes(1);

      // its answer does not take the sheet of the tracks listed under the click
      const area = { featureId: 1, layerBodId: 'ch.bafu.wrz-wildruhezonen_portal', properties: {} };
      identify.mockResolvedValueOnce({
        data: { results: [{ ...area, geometry: { type: 'MultiPolygon' } }] },
      } as never);
      clickAt(map);
      await flushPromises();
      expect(wrapper.findAll('.map-document-sheet')).toHaveLength(1);
      expect(wrapper.find('.ol-track-panel').exists()).toBe(true);

      // the answer of a click followed by another, which a station takes: not wanted any more
      let answer!: (value: unknown) => void;
      identify.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)) as never);
      clickAt(map);
      await flushPromises();
      const station: MapPointerHandler = { priority: 40, onClick: () => true };
      (wrapper.vm as unknown as { addPointerHandler: (h: MapPointerHandler) => void }).addPointerHandler(station);
      clickAt(map);
      answer({
        data: {
          results: [
            {
              featureId: 1,
              layerBodId: 'ch.bafu.wrz-wildruhezonen_portal',
              attributes: {},
              geometry: { type: 'MultiPolygon' },
            },
          ],
        },
      });
      await flushPromises();
      expect(wrapper.find('.protection-sheet').exists()).toBe(false);
      wrapper.unmount();
    });

    it('drops the Swiss answer of a click once its sheet is closed, or a document opened from the page', async () => {
      mockLookups(() => Promise.resolve({ data: { documents: [recentOuting('Recent hike')], truncated: true } }));
      vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
      const answers: ((value: unknown) => void)[] = [];
      vi.mocked(respecterCestProtegerService.identify).mockImplementation(
        () => new Promise((resolve) => answers.push(resolve)) as never
      );
      const area = {
        featureId: 1,
        layerBodId: 'ch.bafu.wrz-wildruhezonen_portal',
        attributes: {},
        properties: {},
        geometry: { type: 'MultiPolygon' },
      };
      const answer = async () => {
        answers.shift()!({ data: { results: [area] } });
        await flushPromises();
      };
      const { wrapper, map } = await showDensity({ protectionAreasByDefault: true });

      clickAt(map);
      await flushPromises();
      await wrapper.find('.ol-track-panel button[aria-label="Close"]').trigger('click');
      await answer();
      expect(wrapper.find('.map-document-sheet').exists()).toBe(false);

      clickAt(map);
      await flushPromises();
      (wrapper.vm as unknown as { openSheet: (document: unknown) => void }).openSheet(route);
      await answer();
      expect(wrapper.find('.protection-sheet').exists()).toBe(false);
      expect(wrapper.findAll('.map-document-sheet')).toHaveLength(1);
      wrapper.unmount();
    });

    it('hides the airspaces of the list waiting behind the sheet of one of its tracks', async () => {
      mockLookups(() => Promise.resolve({ data: { documents: [recentOuting('Recent hike')], truncated: true } }));
      const { wrapper, map } = await showDensity({ documents: [], airspacesOverlay: true });
      useYetixStore().setShowAirspaces(true, false);
      const airspace = {
        layer: { id: 'airspaces-fill' },
        geometry: { type: 'Polygon' },
        properties: { openaip_id: 'ctr', name: 'CTR Annecy', type: 4 },
      };
      vi.spyOn(map, 'queryRenderedFeatures').mockImplementation((_box, { layers }) =>
        layers.includes('airspaces-fill') ? [airspace] : []
      );
      await flushPromises();
      clickAt(map);
      await flushPromises();
      await wrapper.find('.ol-track-panel li a').trigger('click');
      await flushPromises();

      useYetixStore().setShowAirspaces(false, false);
      await flushPromises();
      const back = wrapper.findAll('.map-document-sheet button').find((b) => b.text().startsWith('Tracks here'))!;
      await back.trigger('click');

      expect(wrapper.find('.ol-track-panel').text()).toContain('Recent hike');
      expect(wrapper.find('.ol-track-panel').text()).not.toContain('CTR Annecy');
      wrapper.unmount();
    });
  });

  describe('the filters of the page on the density overlays', () => {
    // a page that gives the map filters of its own, as /map does (WaypointsMapView.vue)
    const filtered = (props: Record<string, unknown>) =>
      defineComponent({
        setup: () => () =>
          h(C2cMap, props, {
            'density-settings': ({ type }: { type: string }) =>
              h('p', { class: `my-filter my-filter-${type}` }, 'Skiing'),
            'density-filters': () => h('p', { class: 'my-tags' }, 'tags'),
          }),
      });
    const chip = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper'], title: string) =>
      wrapper.findAll('.overlay-chip').find((candidate) => candidate.text().startsWith(title))!;

    it('puts a gear on the Outings and Routes chips, with the number of filters on, and what the page puts in a popover', async () => {
      vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
      vi.spyOn(c2c, 'getRoutesHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
      const { wrapper } = await mount(
        {},
        filtered({ syncUrl: true, densitySettingsTitle: 'Activities', densityFilterCount: 2 }),
        '/?overlays=outing'
      );
      await flushPromises();

      // the chip that is on has a gear and the tags are under the chips; the other one has neither
      expect(chip(wrapper, 'Outings').find('.overlay-chip-config').exists()).toBe(true);
      expect(chip(wrapper, 'Outings').find('.overlay-chip-badge').text()).toBe('2');
      expect(chip(wrapper, 'Routes').find('.overlay-chip-config').exists()).toBe(false);
      expect(wrapper.find('.overlay-group-filters .my-tags').exists()).toBe(true);

      // the panel, which is over the page on a small map: the gear is in the body
      await wrapper.get('.ol-control-layer-switcher-button button').trigger('click');
      (document.querySelector('.overlay-chip-config') as HTMLElement).click();
      await flushPromises();
      expect(document.querySelector('.map-popover .my-filter-outing')).not.toBeNull();
      expect(document.querySelector('.map-popover-title')!.textContent).toBe('Activities');

      // a click in the popover is not outside the panel of the layers: it stays open
      document.querySelector('.my-filter')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await flushPromises();
      expect((document.querySelector('.ol-control-layer-switcher') as HTMLElement).style.display).not.toBe('none');

      // the panel closed from its button, as with the keyboard (no pointer outside the popover): the popover with it
      (document.querySelector('.ol-control-layer-switcher-close') as HTMLElement).click();
      await flushPromises();
      expect(document.querySelector('.map-popover')).toBeNull();
      wrapper.unmount();
    });

    it('has no filter gear nor tags on a page that has no filters for them, as a list', async () => {
      vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
      const { wrapper } = await mountMap({ syncUrl: true }, '/?overlays=outing,route');
      // the gear of the outings overlay is the one of its partner tracks, not a filter of the page
      expect(chip(wrapper, 'Routes').find('.overlay-chip-config').exists()).toBe(false);
      expect(wrapper.find('.overlay-group-filters').exists()).toBe(false);
      wrapper.unmount();
    });

    it('asks the API once for a burst of changes of the filters, for each overlay', async () => {
      vi.useFakeTimers();
      try {
        const outings = vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
        const routes = vi.spyOn(c2c, 'getRoutesHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
        const props = reactive<Record<string, unknown>>({ syncUrl: true, tracksFilters: null, routesFilters: null });
        const { wrapper } = await mount(
          {},
          defineComponent({ setup: () => () => h(C2cMap, props) }),
          '/?overlays=outing,route'
        );
        await flushPromises();
        expect([outings, routes].map((spy) => spy.mock.calls.length)).toEqual([1, 1]);

        for (const act of ['skitouring', 'skitouring,hiking', 'skitouring,hiking,snowshoeing']) {
          props.tracksFilters = { act };
          props.routesFilters = { act };
          await flushPromises();
          await vi.advanceTimersByTimeAsync(100);
        }
        // nothing asked yet: the last change is waited for
        expect([outings, routes].map((spy) => spy.mock.calls.length)).toEqual([1, 1]);

        await vi.advanceTimersByTimeAsync(300);
        expect([outings, routes].map((spy) => spy.mock.calls.length)).toEqual([2, 2]);
        expect(outings.mock.calls[1][0]).toMatchObject({ act: 'skitouring,hiking,snowshoeing' });
        expect(routes.mock.calls[1][0]).toMatchObject({ act: 'skitouring,hiking,snowshoeing' });
        wrapper.unmount();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('settings of the document maps, kept on this device', () => {
    const heatmap = () =>
      vi
        .spyOn(c2c, 'getOutingsHeatmap')
        .mockResolvedValue({ data: { buckets: [{ x: 750000, y: 5760000, count: 3 }] } } as never);
    const queryOf = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      (wrapper.vm as unknown as { $route: { query: unknown } }).$route.query;
    const stored = () => JSON.parse(window.localStorage.getItem('DocumentMap.preferences') ?? '{}').settings;

    beforeEach(() => window.localStorage.removeItem('DocumentMap.preferences'));
    afterEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

    it('stores the settings that differ from the default but the overlays, and writes all of them in the URL', async () => {
      heatmap();
      const { wrapper } = await mountMap({ rememberSettings: true }, '/routes/1/fr?debug=1#description');
      const [baseLayers, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');

      await baseLayers.findAll(':scope > *')[2].trigger('click');
      await slopesLayers.findAll(':scope > *')[1].trigger('click');
      await wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((button) => button.text() === 'Outings')!
        .trigger('click');
      await flushPromises();
      expect(stored()).toEqual({ category: 'ortho', slopes: 'ign' });
      expect(queryOf(wrapper)).toEqual({ debug: '1', layer: 'esri', slopes: 'ign', overlays: 'outing' });
      expect((wrapper.vm as unknown as { $route: { hash: string } }).$route.hash).toBe('#description');

      await baseLayers.findAll(':scope > *')[1].trigger('click');
      await flushPromises();
      expect(stored()).toEqual({ slopes: 'ign' });
      expect(queryOf(wrapper)).toEqual({ debug: '1', slopes: 'ign', overlays: 'outing' });
      wrapper.unmount();
    });

    it('shows the stored settings on the next document map, but not the overlays a device stored before', async () => {
      const outings = heatmap();
      window.localStorage.setItem(
        'DocumentMap.preferences',
        // a layer stored before the categories: its category
        JSON.stringify({ settings: { layer: 'esri', slopes: 'ign', overlays: 'outing' } })
      );
      const { wrapper, map } = await mountMap({ rememberSettings: true }, '/routes/2/fr');

      expect(map.layout['ESRI World Imagery'].visibility).toBe('visible');
      expect(map.layout['IGN Slopes'].visibility).toBe('visible');
      expect(outings).not.toHaveBeenCalled();
      expect(map.layout['heatmap-outing']?.visibility ?? 'none').toBe('none');
      wrapper.unmount();
    });

    it('shows the settings of a shared link, over the stored ones, without storing them', async () => {
      const outings = heatmap();
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { category: 'ortho' } }));
      const { wrapper, map } = await mountMap(
        { rememberSettings: true },
        '/routes/1/fr?layer=es&slopes=ign&overlays=outing&protection=1'
      );

      expect(map.layout['IGN raster (es)'].visibility).toBe('visible');
      expect(map.layout['IGN Slopes'].visibility).toBe('visible');
      expect(outings).toHaveBeenCalled();
      expect(map.layout['heatmap-outing'].visibility).toBe('visible');
      expect(map.layout['protection-fill'].visibility).toBe('visible');
      expect(stored()).toEqual({ category: 'ortho' });
      expect(queryOf(wrapper)).toEqual({ layer: 'es', slopes: 'ign', overlays: 'outing', protection: '1' });
      wrapper.unmount();
    });

    it('stores only the setting the user changes, not the others of a shared link', async () => {
      heatmap();
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { protection: '1' } }));
      const { wrapper, map } = await mountMap({ rememberSettings: true }, '/routes/1/fr?layer=es&overlays=outing');
      const [, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');

      await slopesLayers.findAll(':scope > *')[1].trigger('click');
      await flushPromises();
      expect(map.layout['IGN raster (es)'].visibility).toBe('visible');
      expect(stored()).toEqual({ slopes: 'ign', protection: '1' });
      expect(queryOf(wrapper)).toEqual({ layer: 'es', slopes: 'ign', overlays: 'outing', protection: '1' });
      wrapper.unmount();
    });

    it('keeps the shown protection areas when the map of an outing changes its layer', async () => {
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { protection: '1' } }));
      const { wrapper } = await mountMap({ rememberSettings: true }, '/outings/1/fr');
      const [baseLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');

      await baseLayers.findAll(':scope > *')[2].trigger('click');
      await flushPromises();
      expect(stored()).toEqual({ category: 'ortho', protection: '1' });
      wrapper.unmount();
    });

    it('shows the layer of the stored category in the country of each document', async () => {
      const inCountry = (id: number) => ({ ...route, areas: [{ document_id: 14400 }, { document_id: id }] });
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { category: 'national' } }));

      const { wrapper, map } = await mountMap({ documents: [inCountry(14274)], rememberSettings: true }, '/routes/1');
      expect(selectedTitles(wrapper)[0]).toBe('IGN maps');

      // the page of another document, in the same map
      await wrapper.setProps({ documents: [inCountry(14067)] });
      await flushPromises();
      expect(selectedTitles(wrapper)[0]).toBe('SwissTopo');
      expect(map.layout.SwissTopo.visibility).toBe('visible');

      // in Catalonia (Spain, Girona): the ICGC map, not the IGN Spain one
      await wrapper.setProps({ documents: [{ ...route, areas: [{ document_id: 14267 }, { document_id: 279939 }] }] });
      await flushPromises();
      expect(selectedTitles(wrapper)[0]).toBe('ICGC raster (ca)');

      // no national map in Italy
      await wrapper.setProps({ documents: [inCountry(14270)] });
      await flushPromises();
      expect(selectedTitles(wrapper)[0]).toBe('OpenTopoMap');
      expect(stored()).toEqual({ category: 'national' });
      wrapper.unmount();

      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { category: 'ortho' } }));
      const other = await mountMap({ documents: [inCountry(14081)], rememberSettings: true }, '/routes/1');
      // no orthophoto of the United Kingdom
      expect(selectedTitles(other.wrapper)[0]).toBe('ESRI World Imagery');
      other.wrapper.unmount();
    });

    it('keeps the category of a layer clicked on a document, not the layer', async () => {
      const { wrapper } = await mountMap(
        { documents: [{ ...route, areas: [{ document_id: 14274 }] }], rememberSettings: true },
        '/routes/1'
      );
      const [baseLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');

      await baseLayers
        .findAll(':scope > *')
        .find((button) => button.text() === 'SwissTopo')!
        .trigger('click');
      await flushPromises();
      expect(selectedTitles(wrapper)[0]).toBe('SwissTopo');
      expect(stored()).toEqual({ category: 'national' });
      wrapper.unmount();

      const next = await mountMap(
        { documents: [{ ...route, areas: [{ document_id: 14274 }] }], rememberSettings: true },
        '/routes/2'
      );
      expect(selectedTitles(next.wrapper)[0]).toBe('IGN maps');
      next.wrapper.unmount();
    });

    it('writes the stored settings in the URL of a document page, and the side the page pinned the map on', async () => {
      window.localStorage.setItem(
        'DocumentMap.preferences',
        JSON.stringify({ settings: { category: 'ortho', slopes: 'ign' } })
      );
      const { wrapper } = await mountMap({ rememberSettings: true }, '/routes/1/fr?debug=1');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ debug: '1', layer: 'esri', slopes: 'ign' });

      await wrapper.setProps({ pinnedSide: 'top' });
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ debug: '1', layer: 'esri', slopes: 'ign', pin: 'top' });

      await wrapper.setProps({ pinnedSide: '' });
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ debug: '1', layer: 'esri', slopes: 'ign' });
      wrapper.unmount();
    });

    it('does not write its settings in the URL of a form in preview, which would load the form again, empty', async () => {
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { slopes: 'ign' } }));
      const { wrapper } = await mountMap({ rememberSettings: true }, '/waypoints/add/fr');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({});
      wrapper.unmount();
    });

    it('does not write its settings in the URL of the page the user goes to from the document', async () => {
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { slopes: 'ign' } }));
      const { wrapper } = await mountMap({ rememberSettings: true }, '/routes/1');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ slopes: 'ign' });

      const router = (wrapper.vm as unknown as { $router: Router }).$router;
      await router.push('/outings/2');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({});

      wrapper.unmount();
    });

    it('writes its settings in the URL of the next document of the same view, whose link has none', async () => {
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { slopes: 'ign' } }));
      const { wrapper } = await mountMap({ rememberSettings: true }, '/routes/1');
      await flushPromises();

      await (wrapper.vm as unknown as { $router: Router }).$router.push('/routes/3');
      await flushPromises();
      expect((wrapper.vm as unknown as { $route: { fullPath: string } }).$route.fullPath).toBe('/routes/3?slopes=ign');
      wrapper.unmount();
    });

    it('leaves the URL of a document page clean without settings, and that of a printed list alone', async () => {
      const clean = await mountMap({ rememberSettings: true }, '/routes/1/fr');
      await flushPromises();
      expect(queryOf(clean.wrapper)).toEqual({});
      clean.wrapper.unmount();

      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { slopes: 'ign' } }));
      const printed = await mountMap({ rememberSettings: true }, '/routes/print');
      await flushPromises();
      expect(queryOf(printed.wrapper)).toEqual({});
      printed.wrapper.unmount();
    });

    it('neither reads nor stores them for a map that did not ask for it (a listing: its query is its filters)', async () => {
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { layer: 'es' } }));
      const { wrapper, map } = await mountMap({}, '/routes?act=skitouring&layer=es');
      const [baseLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');

      expect(map.layout['IGN raster (es)']?.visibility).not.toBe('visible');
      await baseLayers.findAll(':scope > *')[2].trigger('click');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ act: 'skitouring', layer: 'es' });
      expect(stored()).toEqual({ layer: 'es' });
      wrapper.unmount();
    });
  });

  it('tells after a move whether the user made it', async () => {
    const { wrapper, map } = await mountMap({ documents: [route] });
    const moves = () => (wrapper.emitted('move') ?? []).map(([, byUser]) => byUser);
    map.fire('movestart');
    map.fire('moveend');
    map.fire('movestart', { originalEvent: {} });
    map.fire('moveend');
    expect(moves().slice(-2)).toEqual([false, true]);
    wrapper.unmount();
  });

  it('draws the waypoints in the colour of their category when not monochrome', async () => {
    const access = (rating: string) => ({ ...waypoint(5, 'access', 6.84), public_transportation_rating: rating });
    const documents = [
      waypoint(3, 'summit', 6.8),
      waypoint(4, 'hut', 6.82),
      access('good service'),
      waypoint(6, 'webcam', 6.86),
    ];
    const fills = (map: FakeMap) => drawn(map).map((feature) => feature.properties!.circleFill);
    const { wrapper, map } = await mountMap({ documents, monochromeMarkers: true });
    expect(new Set(fills(map))).toEqual(new Set(['#F93', '#4baf50']));

    await wrapper.setProps({ monochromeMarkers: false });
    await flushPromises();
    expect(fills(map)).toEqual(['#008000', '#c99700', '#00008b', '#444444']);
    wrapper.unmount();
  });

  it('draws the places to sleep by what they offer when not monochrome', async () => {
    const hut = (id: number, category?: string) => ({ ...waypoint(id, 'hut', 6.8 + id / 100), hut_category: category });
    const documents = [
      hut(1, 'wardened'),
      hut(2, 'no_warden'),
      hut(3, 'key_needed'),
      hut(4, 'shelter'),
      waypoint(5, 'shelter', 6.85),
      waypoint(6, 'gite', 6.86),
      hut(7),
    ];
    const { wrapper, map } = await mountMap({ documents });
    const looks = drawn(map).map((feature) => [
      feature.properties!.circleFill,
      /data-icon="([^"]+)"/.exec(String(feature.properties!.icon))![1],
    ]);
    expect(looks).toEqual([
      ['#d32f2f', 'hut'],
      ['#d32f2f', 'shelter'],
      ['#c99700', 'key'],
      ['#c99700', 'angle-up'],
      ['#c99700', 'angle-up'],
      ['#d32f2f', 'house-flag'],
      // without its category (an older API): the colour of the places to sleep
      ['#c99700', 'hut'],
    ]);
    wrapper.unmount();
  });

  it('tells its zoom when it is loaded and after each move', async () => {
    const { wrapper, map } = await mountMap();
    map.zoom = 12.5;
    map.fire('moveend');
    expect(wrapper.emitted('zoom')).toEqual([[expect.any(Number)], [12.5]]);
    wrapper.unmount();
  });

  describe('the filter on the extent of the map', () => {
    const queryOf = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      (wrapper.vm as unknown as { $route: { query: Record<string, unknown> } }).$route.query;

    it('on when forced at load: placed on the first results, then filters them in place of the page', async () => {
      const { wrapper, map } = await mountMap({ documents: [], forceFilter: true }, '/routes?act=hiking');
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      const replace = vi.spyOn(wrapper.vm.$router, 'replace');

      // still on the default extent, waiting for the results
      map.fire('moveend');
      await flushPromises();
      expect(queryOf(wrapper).bbox).toBeUndefined();

      await wrapper.setProps({ documents: [route] });
      map.fire('moveend');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ act: 'hiking', bbox: expect.stringMatching(/^-?\d+(,-?\d+){3}$/) });
      expect(replace).toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();

      // moved by the user a moment later: one more step of the history
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
      map.fire('movestart', { originalEvent: {} });
      map.extent = [6, 45, 7, 46];
      map.fire('moveend');
      await flushPromises();
      expect(push).toHaveBeenCalledWith({ query: { act: 'hiking', bbox: expect.any(String) } });
      wrapper.unmount();
    });

    it('asks to sync the results once the user moved the map with the filter off', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
      const label = () => wrapper.find('label[for="filter-documents-with-map"]').text();
      map.fire('moveend');
      await flushPromises();
      expect(label()).toContain('Filter on map extent');

      map.fire('movestart', { originalEvent: {} });
      map.extent = [6, 45, 7, 46];
      map.fire('moveend');
      await flushPromises();
      expect(label()).toContain('Filter on map extent');
      // no size is known here (the observer reports none): the call is the small switch, the card needs a wide map

      await wrapper.find('#filter-documents-with-map').setValue(true);
      await flushPromises();
      expect(queryOf(wrapper).bbox).toEqual(expect.any(String));
      wrapper.unmount();
    });

    it('keeps the sync call small on a narrow map, with the same text, and as a card where it fits', async () => {
      // the observer of the map is kept to report its size here
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 600, configurable: true });
        const call = () => wrapper.find('.ol-control-use-map-as-filter--call').exists();
        const label = () => wrapper.find('label[for="filter-documents-with-map"]').text();
        const sync = async (width: number) => {
          resized(width, 600);
          map.fire('movestart', { originalEvent: {} });
          map.extent = [6, 45, 7, 46];
          map.fire('moveend');
          await flushPromises();
        };

        await sync(NARROW_MAP_WIDTH);
        expect(label()).toContain('Filter on map extent');
        expect(call()).toBe(false);
        expect(wrapper.classes()).not.toContain('c2c-map--sync-call');

        await sync(WIDE_MAP_WIDTH);
        expect(label()).toContain('Filter on map extent');
        expect(call()).toBe(true);
        expect(wrapper.classes()).toContain('c2c-map--sync-call');
        wrapper.unmount();
      } finally {
        vi.stubGlobal('ResizeObserver', observer);
      }
    });

    it('places the controls under the switch when it is shown on the map, not when it is on the page', async () => {
      const slot = document.createElement('div');
      slot.id = 'map-filter-slot';
      document.body.appendChild(slot);
      const onMap = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
      expect(onMap.wrapper.classes()).toContain('c2c-map--filter-switch');
      onMap.wrapper.unmount();
      const onPage = await mountMap(
        { documents: [route], showFilterControl: true, filterControlTarget: '#map-filter-slot' },
        '/routes'
      );
      expect(onPage.wrapper.classes()).not.toContain('c2c-map--filter-switch');
      onPage.wrapper.unmount();
      slot.remove();
    });

    it('keeps the extent framed last while the map has no size (the list of a phone)', async () => {
      // the observer of the map is kept to report its size here
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 600, configurable: true });
        resized(600, 600);
        map.extent = [6, 45, 7, 46];
        map.fire('moveend');
        await wrapper.find('#filter-documents-with-map').setValue(true);
        await flushPromises();
        const framed = queryOf(wrapper).bbox;
        expect(framed).toEqual(expect.any(String));

        // the map hidden: its extent is nil, the filter keeps the one framed before
        resized(0, 0);
        map.extent = [0, 0, 0, 0];
        map.fire('moveend');
        await flushPromises();
        expect(queryOf(wrapper).bbox).toBe(framed);

        // released while hidden: the extent framed last is forgotten, turning it on again has none to restore
        await wrapper.find('#filter-documents-with-map').setValue(false);
        await flushPromises();
        expect(queryOf(wrapper).bbox).toBeUndefined();
        await wrapper.find('#filter-documents-with-map').setValue(true);
        await flushPromises();
        expect(queryOf(wrapper).bbox).toBeUndefined();
        wrapper.unmount();
      } finally {
        vi.stubGlobal('ResizeObserver', observer);
      }
    });

    it('fits the extent a page asked while the map was hidden once it is shown, not its documents', async () => {
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      vi.useFakeTimers();
      try {
        const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
        const height = (value: number) =>
          Object.defineProperty(map.getContainer(), 'clientHeight', { value, configurable: true });
        height(600);
        resized(600, 600);
        // the list of a phone: the map hidden, and the documents of the page change (a journey added)
        height(0);
        resized(0, 0);
        await wrapper.setProps({ documents: [route, { ...route, document_id: 2 }] });
        await flushPromises();
        const exposed = wrapper.vm as unknown as { fitLonLat(extent: number[], padding?: object): void };
        const cameras = map.cameras.length;
        exposed.fitLonLat([5.7, 45.05, 5.94, 45.19], { top: 90, right: 170, bottom: 40, left: 60 });
        expect(map.cameras).toHaveLength(cameras);

        // shown: on the extent asked, with its padding
        height(600);
        resized(390, 600);
        vi.advanceTimersByTime(300);
        await flushPromises();
        expect(map.cameras.at(-1)).toMatchObject({ bounds: [5.7, 45.05, 5.94, 45.19], padding: { right: 170 } });
        wrapper.unmount();
      } finally {
        vi.useRealTimers();
        vi.stubGlobal('ResizeObserver', observer);
      }
    });

    it('keeps the view when the same documents come again, in another array', async () => {
      const wait = () => new Promise((resolve) => setTimeout(resolve, 100));
      const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
      map.fire('movestart', { originalEvent: {} });
      map.fire('moveend');
      await flushPromises();
      map.cameras.length = 0;
      // the same one, with the line of its track besides (/metaskirando, on hover)
      await wrapper.setProps({ documents: [route, { ...route }] });
      await wait();
      expect(map.cameras).toEqual([]);
      wrapper.unmount();
    });

    it('encloses the new results when the search changes, even if the user moved the map', async () => {
      const wait = () => new Promise((resolve) => setTimeout(resolve, 100));
      // the observer of the map is kept to report its size here: on a wide map, the moved map shows the card of the call
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 600, configurable: true });
        resized(WIDE_MAP_WIDTH, 600);
        const call = () => wrapper.find('.ol-control-use-map-as-filter--call').exists();
        map.fire('movestart', { originalEvent: {} });
        map.fire('moveend');
        await flushPromises();
        expect(call()).toBe(true);
        map.cameras.length = 0;
        await wrapper.setProps({ documents: [{ ...route, document_id: 424242 }] });
        await wait();
        expect(map.cameras.length).toBeGreaterThan(0);
        expect(call()).toBe(false);
        wrapper.unmount();
      } finally {
        vi.stubGlobal('ResizeObserver', observer);
      }
    });

    it('encloses the new results when the map is shown again, if they changed while it was hidden', async () => {
      const wait = () => new Promise((resolve) => setTimeout(resolve, 300));
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 600, configurable: true });
        resized(600, 600);
        // the user moved the map, then hid it (the list of a phone) and changed the search
        map.fire('movestart', { originalEvent: {} });
        map.fire('moveend');
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 0, configurable: true });
        resized(0, 0);
        await wait();
        map.cameras.length = 0;
        await wrapper.setProps({ documents: [{ ...route, document_id: 424242 }] });
        await wait();
        expect(map.cameras).toHaveLength(0);
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 600, configurable: true });
        resized(600, 600);
        // the map reports a move of its own while it takes its size back: that must not keep the old view
        map.fire('movestart', { originalEvent: {} });
        map.fire('moveend');
        await wait();
        expect(map.cameras.length).toBeGreaterThan(0);
        wrapper.unmount();
      } finally {
        vi.stubGlobal('ResizeObserver', observer);
      }
    });

    it('does not take the extent of a container collapsed before its observer reports it', async () => {
      // the observer of the map is kept to report its size here
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 600, configurable: true });
        resized(600, 600);
        map.extent = [6, 45, 7, 46];
        map.fire('moveend');
        await wrapper.find('#filter-documents-with-map').setValue(true);
        await flushPromises();
        const framed = queryOf(wrapper).bbox;

        // the container has no height, the observer has not run yet: its moveend keeps the extent framed
        Object.defineProperty(map.getContainer(), 'clientHeight', { value: 0, configurable: true });
        map.extent = [0, 0, 0, 300];
        map.fire('moveend');
        await flushPromises();
        expect(queryOf(wrapper).bbox).toBe(framed);
        wrapper.unmount();
      } finally {
        vi.stubGlobal('ResizeObserver', observer);
      }
    });

    it('makes one step of the history of the moves close to each other', async () => {
      let now = 1_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      const { wrapper, map } = await mountMap({ documents: [route], forceFilter: true }, '/routes?bbox=1,2,3,4');
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      const replace = vi.spyOn(wrapper.vm.$router, 'replace');
      const move = async (extent: [number, number, number, number], after: number) => {
        now += after;
        map.fire('movestart', { originalEvent: {} });
        map.extent = extent;
        map.fire('moveend');
        await flushPromises();
      };

      await move([6, 45, 7, 46], 0);
      await move([6.1, 45, 7.1, 46], 20_000);
      await move([6.2, 45, 7.2, 46], 20_000);
      expect(push).toHaveBeenCalledTimes(1);
      expect(replace).toHaveBeenCalledTimes(2);

      // after a pause
      await move([6.3, 45, 7.3, 46], 31_000);
      expect(push).toHaveBeenCalledTimes(2);
      wrapper.unmount();
    });

    it('turned on when the results are hidden', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
      map.fire('moveend');
      await flushPromises();
      expect(queryOf(wrapper).bbox).toBeUndefined();

      await wrapper.setProps({ forceFilter: true });
      await flushPromises();
      expect(queryOf(wrapper).bbox).toEqual(expect.any(String));
      expect((wrapper.find('#filter-documents-with-map').element as HTMLInputElement).checked).toBe(true);
      wrapper.unmount();
    });

    it('on when the link already has a bbox: the map keeps it in the URL instead of listing the whole world', async () => {
      const { wrapper, map } = await mountMap(
        { documents: [route], showFilterControl: true, syncUrl: true },
        '/waypoints?wtyp=summit&bbox=661598,5649649,681598,5669649'
      );
      map.fire('moveend');
      await flushPromises();
      expect(queryOf(wrapper).bbox).toEqual(expect.any(String));
      expect(queryOf(wrapper).wtyp).toBe('summit');
      expect((wrapper.find('#filter-documents-with-map').element as HTMLInputElement).checked).toBe(true);

      // the extent of the map before it has a size (the list of a phone) is not the one of the link
      map.extent = [6, 45, 7, 46];
      map.fire('moveend');
      await flushPromises();
      expect(queryOf(wrapper).bbox).toBe('661598,5649649,681598,5669649');
      wrapper.unmount();
    });

    it('released when another control removes the bbox of the link, unless forced', async () => {
      const checked = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
        (wrapper.find('#filter-documents-with-map').element as HTMLInputElement).checked;
      const link = '/waypoints?bbox=661598,5649649,681598,5669649&nmr=10';
      const { wrapper } = await mountMap({ documents: [route], showFilterControl: true, syncUrl: true }, link);
      expect(checked(wrapper)).toBe(true);
      await wrapper.vm.$router.push({ query: {} });
      await flushPromises();
      expect(checked(wrapper)).toBe(false);
      wrapper.unmount();

      const forced = await mountMap(
        { documents: [route], showFilterControl: true, syncUrl: true, forceFilter: true },
        link
      );
      await forced.wrapper.vm.$router.push({ query: {} });
      await flushPromises();
      expect(checked(forced.wrapper)).toBe(true);
      forced.wrapper.unmount();
    });

    it('off by default, even with results', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
      map.fire('moveend');
      await flushPromises();
      expect(queryOf(wrapper).bbox).toBeUndefined();
      expect((wrapper.find('#filter-documents-with-map').element as HTMLInputElement).checked).toBe(false);
      wrapper.unmount();
    });

    it('stays on when the results are shown again: the list is the one of the area that was framed', async () => {
      const checkbox = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
        wrapper.find('#filter-documents-with-map').element as HTMLInputElement;
      const { wrapper, map } = await mountMap({ documents: [route], showFilterControl: true }, '/routes');
      map.fire('moveend');
      await flushPromises();
      expect(checkbox(wrapper).checked).toBe(false);

      await wrapper.setProps({ forceFilter: true });
      await flushPromises();
      expect(checkbox(wrapper).checked).toBe(true);
      await wrapper.setProps({ forceFilter: false });
      await flushPromises();
      expect(checkbox(wrapper).checked).toBe(true);
      expect(queryOf(wrapper).bbox).toEqual(expect.any(String));

      // the user can still release it
      await wrapper.find('#filter-documents-with-map').setValue(false);
      await flushPromises();
      expect(queryOf(wrapper).bbox).toBeUndefined();
      wrapper.unmount();
    });
  });

  describe('the filter control, where the map is hidden', () => {
    it('is told in the place the page gives it while the map filters, and removed there', async () => {
      const slot = document.createElement('div');
      slot.id = 'map-filter-slot';
      document.body.appendChild(slot);
      const { wrapper, map } = await mountMap(
        { documents: [route], showFilterControl: true, filterControlTarget: '#map-filter-slot' },
        '/routes'
      );
      map.fire('moveend');
      await flushPromises();

      const label = () => slot.querySelector<HTMLElement>('.map-extent-label');
      expect(label()).toBeNull();
      expect(wrapper.find('#filter-documents-with-map').exists()).toBe(false);
      // the map alone, then its results
      await wrapper.setProps({ forceFilter: true });
      await wrapper.setProps({ forceFilter: false });
      await flushPromises();
      expect(label()).not.toBeNull();
      label()!.click();
      await flushPromises();
      expect(label()).toBeNull();
      wrapper.unmount();
      slot.remove();
    });

    it('is shown in a place of the same page, rendered with the map (a client-side navigation to a list)', async () => {
      // the page renders its place and the map in one pass: the map mounts before the place is in the document, which
      // the teleport must wait for (else the control is lost, and the page stays on its loading state)
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const Page = defineComponent({
        setup: () => () =>
          h('div', [
            h('div', { id: 'map-filter-slot' }),
            h(C2cMap, { documents: [route], showFilterControl: true, filterControlTarget: '#map-filter-slot' }),
          ]),
      });
      try {
        const { wrapper } = await mount({}, Page);
        const map = state.maps[state.maps.length - 1];
        map.fire('moveend');
        await flushPromises();

        expect(document.querySelector('#map-filter-slot .ol-control-use-map-as-filter')).not.toBeNull();
        expect(warn.mock.calls.flat().join(' ')).not.toContain('Failed to locate Teleport target');
        wrapper.unmount();
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('the overlays of points and the view in the URL', () => {
    const queryOf = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      (wrapper.vm as unknown as { $route: { query: Record<string, unknown> } }).$route.query;

    it('follows the point overlays in the URL, and leaves those stored for Yeti alone, even after a click', async () => {
      const key = 'Yeti.preferences';
      window.localStorage.removeItem(key);
      const { wrapper } = await mountMap({ syncUrl: true, snowOverlays: true }, '/routes?overlays=nivoses,ffvl');
      const yetix = useYetixStore();
      expect([yetix.showNivoses, yetix.showFfvl, yetix.showRomma]).toEqual([true, true, false]);
      const router = (wrapper.vm as unknown as { $router: Router }).$router;
      await router.push('/routes?overlays=romma');
      await flushPromises();
      expect([yetix.showNivoses, yetix.showFfvl, yetix.showRomma]).toEqual([false, false, true]);
      expect(window.localStorage.getItem(key)).toBeNull();
      await wrapper
        .findAll('.overlay-chip')
        .find((chip) => chip.find('.overlay-chip-title').text() === 'FlowCapt sensors')!
        .trigger('click');
      await flushPromises();
      expect(queryOf(wrapper).overlays).toBe('romma,flowcapt');
      await router.push('/map?overlays=outing');
      await flushPromises();
      expect(yetix.showFlowcapt).toBe(false);
      expect(window.localStorage.getItem(key)).toBeNull();
      wrapper.unmount();
    });

    it('writes the view only for a page that asks, replacing its URL as the map moves', async () => {
      const { wrapper, map } = await mountMap({ syncView: true }, '/yeti');
      map.fire('moveend');
      await flushPromises();
      expect(String(queryOf(wrapper).bbox).split(',')).toHaveLength(4);
      wrapper.unmount();

      const other = await mountMap({}, '/yeti');
      other.map.fire('moveend');
      await flushPromises();
      expect(queryOf(other.wrapper).bbox).toBeUndefined();
      other.wrapper.unmount();
    });
  });

  describe('settings in the URL of a list (syncUrl)', () => {
    const queryOf = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      (wrapper.vm as unknown as { $route: { query: unknown } }).$route.query;
    const stored = () => window.localStorage.getItem('DocumentMap.preferences');

    beforeEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

    it('shows the settings of the query, without storing them', async () => {
      const outings = vi
        .spyOn(c2c, 'getOutingsHeatmap')
        .mockResolvedValue({ data: { buckets: [{ x: 750000, y: 5760000, count: 3 }] } } as never);
      const { wrapper, map } = await mountMap(
        { syncUrl: true },
        '/routes?act=skitouring&layer=es&slopes=ign&overlays=outing'
      );

      expect(map.layout['IGN raster (es)'].visibility).toBe('visible');
      expect(map.layout['IGN Slopes'].visibility).toBe('visible');
      expect(outings).toHaveBeenCalled();
      expect(map.layout['heatmap-outing'].visibility).toBe('visible');
      expect(stored()).toBeNull();
      wrapper.unmount();
    });

    it('writes the settings the user changes in the query, next to the search filters, and not in the storage', async () => {
      vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
      const { wrapper } = await mountMap({ syncUrl: true }, '/routes?act=skitouring&bbox=1,2,3,4');
      const [baseLayers, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');

      await baseLayers.findAll(':scope > *')[2].trigger('click');
      await slopesLayers.findAll(':scope > *')[1].trigger('click');
      await wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((button) => button.text() === 'Routes')!
        .trigger('click');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({
        act: 'skitouring',
        bbox: '1,2,3,4',
        layer: 'esri',
        slopes: 'ign',
        overlays: 'route',
      });

      await baseLayers.findAll(':scope > *')[1].trigger('click');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ act: 'skitouring', bbox: '1,2,3,4', slopes: 'ign', overlays: 'route' });
      expect(stored()).toBeNull();
      wrapper.unmount();
    });

    it('follows the query when it changes (back, another link)', async () => {
      const { wrapper, map } = await mountMap({ syncUrl: true }, '/routes?layer=es');
      const router = (wrapper.vm as unknown as { $router: { replace(to: object): Promise<unknown> } }).$router;

      await router.replace({ query: { act: 'hiking', slopes: 'swiss' } });
      await flushPromises();
      expect(map.layout['IGN raster (es)'].visibility).not.toBe('visible');
      expect(map.layout['SwissTopo Slopes'].visibility).toBe('visible');
      expect(queryOf(wrapper)).toEqual({ act: 'hiking', slopes: 'swiss' });
      wrapper.unmount();
    });

    it('turns the overlays on again when the "Map" menu link is followed after the user turned them off', async () => {
      const density = { data: { buckets: [{ x: 750000, y: 5760000, count: 3 }] } } as never;
      vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue(density);
      vi.spyOn(c2c, 'getRoutesHeatmap').mockResolvedValue(density);
      const { wrapper, map } = await mountMap({ syncUrl: true }, '/waypoints?overlays=outing,route');
      expect(map.layout['heatmap-outing'].visibility).toBe('visible');
      expect(map.layout['heatmap-route'].visibility).toBe('visible');

      await wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((button) => button.text() === 'Outings')!
        .trigger('click');
      await flushPromises();
      expect(map.layout['heatmap-outing'].visibility).toBe('none');
      expect(queryOf(wrapper)).toEqual({ overlays: 'route' });

      await (wrapper.vm as unknown as { $router: Router }).$router.push('/waypoints?overlays=outing,route');
      await flushPromises();
      expect(map.layout['heatmap-outing'].visibility).toBe('visible');
      expect(map.layout['heatmap-route'].visibility).toBe('visible');
      wrapper.unmount();
    });
  });

  describe('the "Waypoints" overlay', () => {
    const queryOf = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      (wrapper.vm as unknown as { $route: { query: unknown } }).$route.query;
    const stored = () => JSON.parse(window.localStorage.getItem('DocumentMap.preferences') ?? '{}');
    const button = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      wrapper.findAll('.layer-button, .overlay-chip').find((element) => element.text() === 'Waypoints');
    const answer = (documents: object[], total = documents.length) =>
      vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockResolvedValue({ data: { documents, total } } as never);
    const nearbyKeys = (map: FakeMap) => drawnKeys(map).filter((key) => key.startsWith('nearby:'));
    // the overlay fetches after the map stopped moving (debounced)
    const moved = async (map: FakeMap) => {
      map.fire('moveend');
      await new Promise((resolve) => setTimeout(resolve, 500));
      await flushPromises();
    };
    const pageRoute = {
      ...route,
      associations: { waypoints: [waypoint(3, 'summit', 6.82)] },
    };

    beforeEach(() => window.localStorage.removeItem('DocumentMap.preferences'));
    afterEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

    it('is offered on every map, off without a type of page, but not when comparing two versions', async () => {
      const getAll = answer([]);
      const without = await mountMap({ documents: [route] });
      expect(button(without.wrapper)).toBeDefined();
      expect(button(without.wrapper)!.classes('selected')).toBe(false);
      expect(getAll).not.toHaveBeenCalled();
      without.wrapper.unmount();

      answer([]);
      const withScope = await mountMap({ documents: [route], overlayScope: 'outing' });
      expect(button(withScope.wrapper)).toBeDefined();
      withScope.wrapper.unmount();

      const diff = await mountMap({ oldDocument: route, newDocument: route, overlayScope: 'route' });
      expect(button(diff.wrapper)).toBeUndefined();
      diff.wrapper.unmount();
    });

    it('shows, on a route page, the waypoints of the view under its own ones, without duplicates', async () => {
      storeWaypointsOverlay('route', true);
      const getAll = answer([waypoint(3, 'summit', 6.82), waypoint(7, 'hut', 6.83), waypoint(8, 'virtual', 6.84)]);
      const { wrapper, map } = await mountMap(
        { documents: [pageRoute], overlayScope: 'route', rememberSettings: true },
        '/routes/1/fr'
      );

      expect(getAll).toHaveBeenCalledTimes(1);
      const [params, signal] = getAll.mock.calls[0];
      expect(params).toMatchObject({ limit: 500 });
      expect(String((params as Record<string, unknown>).bbox).split(',')).toHaveLength(4);
      expect(signal).toBeInstanceOf(AbortSignal);
      expect(nearbyKeys(map)).toEqual(['nearby:w:7:point']);
      expect(drawnKeys(map)).toContain('waypoints:w:3:point');
      const nearby = drawn(map).find((feature) => feature.properties!.key === 'nearby:w:7:point')!;
      // the markers of /map
      expect(nearby.properties).toMatchObject({ group: 'nearby' });
      expect(nearby.properties).not.toHaveProperty('opacity');
      expect(button(wrapper)!.classes()).toContain('selected');
      // written in the URL: not the default of the route pages
      expect(queryOf(wrapper)).toEqual({ waypoints: '1' });

      // the same box: no new request
      await moved(map);
      expect(getAll).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });

    it('asks once for a box while its answer is on its way, and again after a failure', async () => {
      let fail!: (error: Error) => void;
      const getAll = vi
        .spyOn(c2c.waypoint as DocumentService, 'getAll')
        .mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)) as never)
        .mockResolvedValue({ data: { documents: [waypoint(7, 'hut', 6.83)], total: 1 } } as never);
      const { wrapper, map } = await mountMap({ documents: [route], overlayScope: 'waypoint' });
      expect(getAll).toHaveBeenCalledTimes(1);

      await moved(map);
      expect(getAll).toHaveBeenCalledTimes(1);

      fail(new Error('network'));
      await flushPromises();
      await moved(map);
      expect(getAll).toHaveBeenCalledTimes(2);
      expect(nearbyKeys(map)).toEqual(['nearby:w:7:point']);
      wrapper.unmount();
    });

    it('fetches nothing below the zoom of /map, and says to zoom in', async () => {
      const getAll = answer([waypoint(7, 'hut', 6.83)], 1200);
      const { wrapper, map } = await mountMap({ documents: [route], overlayScope: 'waypoint' });
      expect(getAll).toHaveBeenCalledTimes(1);
      expect(wrapper.find('.c2c-map-hint').text()).toBe('Zoom in to see all the waypoints (1 / 1200)');

      map.zoom = 8;
      await moved(map);
      expect(getAll).toHaveBeenCalledTimes(1);
      expect(nearbyKeys(map)).toEqual([]);
      expect(wrapper.find('.c2c-map-hint').text()).toBe('Zoom in to show more data');
      wrapper.unmount();
    });

    it('is off by default on an outing page; a click turns it on for the outing pages only, and is kept', async () => {
      const getAll = answer([waypoint(7, 'hut', 6.83)]);
      const first = await mountMap(
        { documents: [route], overlayScope: 'outing', rememberSettings: true },
        '/outings/2'
      );
      expect(getAll).not.toHaveBeenCalled();
      expect(first.wrapper.find('.c2c-map-hint').exists()).toBe(false);

      await button(first.wrapper)!.trigger('click');
      await flushPromises();
      expect(getAll).toHaveBeenCalledTimes(1);
      expect(nearbyKeys(first.map)).toEqual(['nearby:w:7:point']);
      expect(stored()).toEqual({ 'waypointsOverlay.outing': true });
      expect(queryOf(first.wrapper)).toEqual({ waypoints: '1' });

      await button(first.wrapper)!.trigger('click');
      await flushPromises();
      expect(nearbyKeys(first.map)).toEqual([]);
      expect(stored()).toEqual({ 'waypointsOverlay.outing': false });
      expect(queryOf(first.wrapper)).toEqual({});
      first.wrapper.unmount();

      // the next outing page shows the state stored for the outing pages
      storeWaypointsOverlay('outing', true);
      const second = await mountMap(
        { documents: [route], overlayScope: 'outing', rememberSettings: true },
        '/outings/3'
      );
      expect(button(second.wrapper)!.classes()).toContain('selected');
      second.wrapper.unmount();
    });

    it('follows the link of the page over the stored state, without storing it', async () => {
      answer([]);
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ 'waypointsOverlay.route': true }));
      const { wrapper } = await mountMap(
        { documents: [route], overlayScope: 'route', rememberSettings: true },
        '/routes/1/fr?waypoints=0'
      );
      expect(button(wrapper)!.classes()).not.toContain('selected');
      expect(stored()).toEqual({ 'waypointsOverlay.route': true });
      wrapper.unmount();
    });

    it('on a list of waypoints, turned on by its link, skips the results: their markers win', async () => {
      const getAll = answer([waypoint(3, 'summit', 6.82), waypoint(7, 'hut', 6.83)]);
      const results = [waypoint(3, 'summit', 6.82), waypoint(4, 'pass', 6.81)];
      const { wrapper, map } = await mountMap(
        { documents: results, overlayScope: 'list-waypoint', syncUrl: true },
        '/waypoints?waypoints=1'
      );
      expect(getAll).toHaveBeenCalledTimes(1);
      expect(nearbyKeys(map)).toEqual(['nearby:w:7:point']);
      expect(stored()).toEqual({});

      // back to the list without it: the state of the lists of waypoints, off
      await (wrapper.vm as unknown as { $router: Router }).$router.push('/waypoints');
      await flushPromises();
      expect(nearbyKeys(map)).toEqual([]);
      wrapper.unmount();
    });
  });

  describe('the overlays of points, offered by every map', () => {
    const chips = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      wrapper.findAll('.overlay-chip-title').map((title) => title.text());

    it('lists Data-Avalanche, the beacons and stations among the overlays, off until the user shows them', async () => {
      const { wrapper } = await mountMap({ documents: [], snowOverlays: true });
      expect(chips(wrapper)).toEqual(
        expect.arrayContaining([
          'Data-Avalanche',
          'Weather stations',
          'ROMMA stations',
          'FlowCapt sensors',
          'FFVL beacons',
        ])
      );
      const yetix = useYetixStore();
      expect(yetix.showNivoses).toBe(false);
      await wrapper
        .findAll('.overlay-chip')
        .find((chip) => chip.find('.overlay-chip-title').text() === 'Weather stations')!
        .trigger('click');
      expect(yetix.showNivoses).toBe(true);
      // only Data-Avalanche has settings: the whole history
      expect(wrapper.findAll('.overlay-chip-config')).toHaveLength(0);
      const avalanche = wrapper
        .findAll('.overlay-chip')
        .find((chip) => chip.find('.overlay-chip-title').text() === 'Data-Avalanche')!;
      await avalanche.trigger('click');
      expect(avalanche.find('.overlay-chip-config').exists()).toBe(true);
      await avalanche.find('.overlay-chip-config').trigger('click');
      expect(avalanche.text()).toContain('View all avalanche history');
      expect(
        wrapper
          .findAll('.overlay-chip')
          .find((chip) => chip.find('.overlay-chip-title').text() === 'Weather stations')!
          .classes()
      ).toContain('selected');
      wrapper.unmount();
    });

    it('lists the layers of winter in their order only on the maps that offer them, and keeps the choice', async () => {
      const offered = await mountMap({ documents: [], snowOverlays: true });
      const titles = chips(offered.wrapper);
      const at = titles.indexOf('Avalanche bulletins');
      expect(titles.slice(at, at + 7)).toEqual([
        'Avalanche bulletins',
        'Data-Avalanche',
        'Winter hiking routes',
        'Weather stations',
        'ROMMA stations',
        'FlowCapt sensors',
        'FFVL beacons',
      ]);
      offered.wrapper.unmount();

      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const { wrapper, router, map } = await mountMap({ documents: [], syncUrl: true }, '/routes?overlays=romma');
      // switched on elsewhere: the store is shared by the maps (each mount of the tests has its own: the one of this map)
      const yetix = useYetixStore();
      yetix.setShowAvalancheBulletins(true, false);
      yetix.setShowWinterRoute(true, false);
      yetix.setShowDataAvalanche(true, false);
      yetix.setShowNivoses(true, false);
      // the overlays loaded on demand would be there
      await import('@/components/yeti/maplibre/bulletins-overlay');
      await import('@/components/yeti/maplibre/winter-routes-overlay');
      await flushPromises();
      for (const title of ['Avalanche bulletins', 'Data-Avalanche', 'Winter hiking routes', 'Weather stations']) {
        expect(chips(wrapper)).not.toContain(title);
      }
      // nothing of them is drawn, asked or written, and the choice stays for the next map that offers them
      expect(map.getLayersOrder()).not.toContain('yeti-winter-routes');
      const visibility = (id: string) => map.layout[id].visibility;
      expect(['yeti-romma', 'yeti-nivoses', 'yeti-data-avalanche'].map(visibility)).toEqual([
        'visible',
        'none',
        'none',
      ]);
      expect(fetchSpy.mock.calls.map(([url]) => String(url)).join()).not.toMatch(
        /weather-stations|avalanche|bulletin|ensg/i
      );
      expect(router.currentRoute.value.query.overlays).toBe('romma');
      expect([yetix.showAvalancheBulletins, yetix.showWinterRoute, yetix.showDataAvalanche, yetix.showNivoses]).toEqual(
        [true, true, true, true]
      );
      wrapper.unmount();
    });

    it('offers the airspaces only where the page says so, off, then drawn, credited and in the URL', async () => {
      const elsewhere = await mountMap({ documents: [] });
      expect(chips(elsewhere.wrapper)).not.toContain('Airspaces');
      elsewhere.wrapper.unmount();

      const { wrapper, map, router } = await mountMap({ documents: [], airspacesOverlay: true, syncUrl: true }, '/map');
      const titles = chips(wrapper);
      expect(titles.indexOf('Airspaces')).toBe(titles.indexOf('FFVL beacons') + 1);
      expect(map.layout['airspaces-fill'].visibility).toBe('none');
      expect(wrapper.find('.ol-attribution').text()).not.toContain('openAIP');

      await wrapper
        .findAll('.overlay-chip')
        .find((chip) => chip.find('.overlay-chip-title').text() === 'Airspaces')!
        .trigger('click');
      await flushPromises();
      expect(useYetixStore().showAirspaces).toBe(true);
      expect(map.layout['airspaces-fill'].visibility).toBe('visible');
      expect(wrapper.find('.ol-attribution').text()).toContain('openAIP');
      expect(router.currentRoute.value.query.overlays).toBe('airspaces');
      useYetixStore().setShowAirspaces(false);
      wrapper.unmount();
    });

    it('opens the card of the airspaces in the sheet of the map, as that of a sensitive area', async () => {
      const { wrapper, map } = await mountMap({ documents: [], airspacesOverlay: true });
      useYetixStore().setShowAirspaces(true, false);
      await flushPromises();
      const click = () =>
        map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.1, lat: 45.9 }, originalEvent: {} });
      const sheet = () => wrapper.find('.c2c-map > .airspace-sheet');
      map.rendered = [
        {
          layer: { id: 'airspaces-fill' },
          geometry: { type: 'Polygon' },
          properties: { openaip_id: 'ctr', name: 'CTR Annecy', type: 4, lower_value: 0, lower_unit: 1, lower_datum: 0 },
        },
      ];
      click();
      await flushPromises();
      expect(sheet().exists()).toBe(true);
      expect(sheet().find('h2').text()).toBe('Airspaces');
      expect(sheet().text()).toContain('CTR Annecy');
      expect(sheet().text()).toContain('openAIP');

      await sheet().find('button[aria-label="Close"]').trigger('click');
      expect(sheet().exists()).toBe(false);
      click();
      await flushPromises();
      expect(sheet().exists()).toBe(true);
      // a click where there is none closes it, and so does hiding them
      map.rendered = [];
      click();
      await flushPromises();
      expect(sheet().exists()).toBe(false);
      map.rendered = [
        { layer: { id: 'airspaces-fill' }, geometry: { type: 'Polygon' }, properties: { openaip_id: 'ctr', type: 4 } },
      ];
      click();
      await flushPromises();
      expect(sheet().exists()).toBe(true);
      useYetixStore().setShowAirspaces(false, false);
      await flushPromises();
      expect(sheet().exists()).toBe(false);
      wrapper.unmount();
    });
  });

  describe('the "Waypoints" button of /map', () => {
    const queryOf = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      (wrapper.vm as unknown as { $route: { query: unknown } }).$route.query;
    const button = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      wrapper.findAll('.layer-button, .overlay-chip').find((element) => element.text() === 'Waypoints');

    beforeEach(() => window.localStorage.removeItem('DocumentMap.preferences'));
    afterEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

    it('is on by default, says so to the page that draws the waypoints, and fetches none itself', async () => {
      const getAll = vi.spyOn(c2c.waypoint as DocumentService, 'getAll');
      const { wrapper } = await mountMap({ documents: [], overlayScope: 'map', syncUrl: true }, '/map?bbox=1,2,3,4');
      expect(button(wrapper)!.classes()).toContain('selected');
      expect(wrapper.emitted('waypoints-overlay')).toEqual([[true]]);
      expect(getAll).not.toHaveBeenCalled();
      expect(wrapper.find('.c2c-map-hint').exists()).toBe(false);

      // the default: not in the URL
      await button(wrapper)!.trigger('click');
      await flushPromises();
      expect(wrapper.emitted('waypoints-overlay')).toEqual([[true], [false]]);
      expect(queryOf(wrapper)).toEqual({ bbox: '1,2,3,4', waypoints: '0' });
      await button(wrapper)!.trigger('click');
      await flushPromises();
      expect(queryOf(wrapper)).toEqual({ bbox: '1,2,3,4' });
      expect(getAll).not.toHaveBeenCalled();
      wrapper.unmount();
    });
  });

  describe('a list shown before its results (a link to the outings of a route)', () => {
    const outing = { document_id: 2, type: 'o', geometry: { geom: point(6.8, 45.9) } };
    // the center of the last camera, in longitude
    const lastLongitude = (map: FakeMap) => (map.cameras[map.cameras.length - 1].center as number[])[0];

    it('fits the first results when they come', async () => {
      const { wrapper, map } = await mountMap({ documents: [] }, '/outings?r=47805');
      // France, until the results come
      expect(lastLongitude(map)).not.toBeCloseTo(6.8, 2);

      await wrapper.setProps({ documents: [outing] });
      expect(lastLongitude(map)).toBeCloseTo(6.8, 6);
      wrapper.unmount();
    });

    it('fits the waypoints of a search on their points, at most at the minimum zoom, with a small margin', async () => {
      // a point in EPSG:3857, near 6.87 E, 45.9 N
      vi.spyOn(c2c.waypoint as DocumentService, 'get').mockResolvedValue({
        data: { geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [765000, 5860000] }) } },
      } as never);
      const { wrapper, map } = await mountMap({ documents: [] }, '/outings?w=123');
      await flushPromises();
      const [west, south, east, north] = map.cameras.at(-1)!.bounds as number[];
      // the point itself, not a box around it
      expect(west).toBeCloseTo(east, 9);
      expect(south).toBeCloseTo(north, 9);
      expect(map.cameras.at(-1)).toMatchObject({ padding: 50, maxZoom: 15 });
      wrapper.unmount();
    });

    it('does not fit the next results, nor results the user moved the map away from', async () => {
      const { wrapper, map } = await mountMap({ documents: [] }, '/outings?r=47805');
      await wrapper.setProps({ documents: [outing] });
      const cameras = map.cameras.length;

      await wrapper.setProps({ documents: [{ ...outing, document_id: 3, geometry: { geom: point(7.5, 46) } }] });
      expect(map.cameras).toHaveLength(cameras);
      wrapper.unmount();

      const moved = await mountMap({ documents: [] }, '/outings?r=47805');
      moved.map.fire('movestart', { originalEvent: new MouseEvent('mousedown') });
      const before = moved.map.cameras.length;
      await moved.wrapper.setProps({ documents: [outing] });
      expect(moved.map.cameras).toHaveLength(before);
      moved.wrapper.unmount();
    });

    it('does not fit the results of another search, even after a first search without results', async () => {
      const { wrapper, map } = await mountMap({ documents: [] }, '/outings?r=47805');
      await wrapper.setProps({ documents: [] });
      await wrapper.vm.$router.push({ query: { r: '47805', act: 'hiking' } });
      const cameras = map.cameras.length;

      await wrapper.setProps({ documents: [outing] });
      expect(map.cameras).toHaveLength(cameras);
      wrapper.unmount();
    });

    it('does not fit the results of the first search after another one, the documents unchanged meanwhile', async () => {
      const { wrapper, map } = await mountMap({ documents: [] }, '/outings?r=47805');
      await wrapper.vm.$router.push({ query: { r: '47805', act: 'hiking' } });
      await wrapper.vm.$router.push({ query: { r: '47805' } });
      await flushPromises();
      const cameras = map.cameras.length;

      await wrapper.setProps({ documents: [outing] });
      expect(map.cameras).toHaveLength(cameras);
      wrapper.unmount();
    });

    it('still fits the results after a change of the layers of the map', async () => {
      const { wrapper, map } = await mountMap({ documents: [] }, '/outings?r=47805');
      await wrapper.vm.$router.push({ query: { r: '47805', layer: 'esri' } });
      await flushPromises();

      await wrapper.setProps({ documents: [outing] });
      expect(lastLongitude(map)).toBeCloseTo(6.8, 6);
      wrapper.unmount();
    });

    it('does not fit the results after a zoom button or a place chosen by the user', async () => {
      const zoomed = await mountMap({ documents: [] }, '/outings?r=47805');
      await zoomed.wrapper.find('.ol-zoom-in').trigger('click');
      const before = zoomed.map.cameras.length;
      await zoomed.wrapper.setProps({ documents: [outing] });
      expect(zoomed.map.cameras).toHaveLength(before);
      zoomed.wrapper.unmount();

      const placed = await mountMap({ documents: [] }, '/outings?r=47805');
      (placed.wrapper.vm as unknown as { recenterOn(item: unknown): void }).recenterOn({
        geometry: { coordinates: [5, 45] },
        properties: {},
      });
      const cameras = placed.map.cameras.length;
      await placed.wrapper.setProps({ documents: [outing] });
      expect(placed.map.cameras).toHaveLength(cameras);
      placed.wrapper.unmount();
    });

    it('fits the results in the 3D view opened while they were loading', async () => {
      const { wrapper, map } = await mountMap({ documents: [], show3d: true }, '/outings?r=47805');
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();

      await wrapper.setProps({
        documents: [outing, { ...outing, document_id: 3, geometry: { geom: point(6.9, 46) } }],
      });
      expect(lastLongitude(map)).toBeCloseTo(6.85, 6);
      expect(map.pitch).toBeGreaterThan(0);
      wrapper.unmount();
    });

    it('keeps the extent of the URL', async () => {
      const { wrapper, map } = await mountMap({ documents: [] }, '/outings?r=47805&bbox=1,2,3,4');
      const cameras = map.cameras.length;

      await wrapper.setProps({ documents: [outing] });
      expect(map.cameras).toHaveLength(cameras);
      wrapper.unmount();
    });
  });

  describe('biodiv-sports areas', () => {
    const fetchData = vi.mocked(biodivSportsService.fetchData);
    // an area around [lon, 45.9]
    const area = (id: number, lon = 6.8, lat = 45.9) => ({
      id,
      name: `area ${id}`,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [lon - 0.001, lat - 0.001],
            [lon + 0.001, lat - 0.001],
            [lon + 0.001, lat + 0.001],
            [lon - 0.001, lat - 0.001],
          ],
        ],
      },
    });
    // a view of about 2 x halfSize metres around a point
    const viewAround = (lon: number, lat: number, halfSize: number) => {
      const degrees = halfSize / 111000;
      return [lon - degrees, lat - degrees, lon + degrees, lat + degrees] as [number, number, number, number];
    };
    const moveTo = async (map: FakeMap, extent: [number, number, number, number]) => {
      map.extent = extent;
      map.fire('moveend');
      await flushPromises();
    };
    const areas = (map: FakeMap) => (map.data.protection as FeatureCollection).features;

    beforeEach(() => {
      fetchData.mockReset();
      vi.mocked(respecterCestProtegerService.hasArea).mockReset().mockResolvedValue(false);
      // a view of a massif: the areas are shown
      state.zoom = 11;
    });

    it('draw a large area (a nature reserve over a massif) lighter than the small ones', async () => {
      // 0.1° around 45.9°: some 85 km²
      const reserve = {
        id: 2,
        name: 'Réserve naturelle',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [6.75, 45.85],
              [6.85, 45.85],
              [6.85, 45.95],
              [6.75, 45.95],
              [6.75, 45.85],
            ],
          ],
        },
      };
      fetchData.mockResolvedValue({ data: { results: [area(1), reserve] } } as never);
      const { wrapper, map } = await mountMap({ protectionAreasByDefault: true });
      await moveTo(map, viewAround(6.8, 45.9, 5000));
      expect(areas(map).map((feature) => feature.properties!.large)).toEqual([false, true]);
      // red for a regulation (a reserve), yellow for a recommendation (the area of a species), as on the Swiss map
      expect(areas(map).map((feature) => feature.properties!.status)).toEqual(['recommended', 'regulated']);
      expect(map.getLayer('protection-fill')).toMatchObject({
        paint: {
          'fill-color': ['match', ['get', 'status'], 'regulated', 'rgb(251, 52, 24)', 'rgb(251, 201, 0)'],
        },
      });
      expect(map.paint['protection-line']['line-color']).toBe('rgb(128, 42, 66)');
      // at the default opacity of the layer (0.7): 0.35 for a small area, a third of it for a large one
      const [, , large, small] = map.paint['protection-fill']['fill-opacity'] as [string, unknown, number, number];
      expect(small).toBeCloseTo(0.35);
      expect(large).toBeCloseTo(0.105);
      wrapper.unmount();
    });

    it('are offered by every map, hidden until the user shows them', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1)] } } as never);
      const { wrapper, map } = await mountMap();
      await moveTo(map, viewAround(7.5, 45.9, 5000));
      expect(fetchData).not.toHaveBeenCalled();
      expect(map.layout['protection-fill']?.visibility ?? 'none').toBe('none');

      const button = wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((candidate) => candidate.text() === 'Sensitive areas')!;
      await button.trigger('click');
      await flushPromises();
      expect(fetchData).toHaveBeenCalledTimes(1);
      expect(map.layout['protection-fill'].visibility).toBe('visible');
      wrapper.unmount();
    });

    it('are shown by default where the page asks, until the user hides them, and say to zoom in', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1)] } } as never);
      state.zoom = 10;
      const { wrapper, map } = await mountMap({ protectionAreasByDefault: true, syncUrl: true });
      const query = () => (wrapper.vm as unknown as { $route: { query: Record<string, unknown> } }).$route.query;
      expect(wrapper.emitted('protection-areas')).toEqual([[true]]);
      await moveTo(map, viewAround(7.5, 45.9, 30000));
      expect(wrapper.find('.c2c-map-hint').text()).toBe('Zoom in to show more data');
      // the default is not written in the link
      expect(query().protection).toBeUndefined();

      map.zoom = 11;
      await moveTo(map, viewAround(7.5, 45.9, 5000));
      expect(wrapper.find('.c2c-map-hint').exists()).toBe(false);
      expect(map.layout['protection-fill'].visibility).toBe('visible');

      const button = wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((candidate) => candidate.text() === 'Sensitive areas')!;
      await button.trigger('click');
      await flushPromises();
      expect(map.layout['protection-fill'].visibility).toBe('none');
      expect(wrapper.emitted('protection-areas')).toEqual([[true], [false]]);
      expect(query().protection).toBe('0');
      wrapper.unmount();
    });

    it('tell a flight without track about the areas for flights between its take-off and its landing', async () => {
      // an area for flights at 6.8, a land one at 6.81, both between the take-off (6.79) and the landing (6.82)
      const aerial = { ...area(1), practices: [3] };
      const land = { ...area(2, 6.81), practices: [1] };
      fetchData.mockResolvedValue({ data: { results: [aerial, land] } } as never);
      const flight = {
        ...route,
        geometry: { geom: point(6.79, 45.9) },
        associations: {
          waypoints: [waypoint(2, 'paragliding_takeoff', 6.79), waypoint(3, 'paragliding_landing', 6.82)],
        },
      };
      const { wrapper, map } = await mountMap({
        checkProtectionAreas: true,
        documents: [flight],
        biodivSportsActivities: ['paragliding'],
      });
      await moveTo(map, viewAround(6.8, 45.9, 3000));
      const crossed = wrapper.emitted('protection-areas-crossed')![0]![0] as { id: number; aerial: boolean }[];
      // neither end is in an area: the area for flights is flown over, the land one is left alone
      expect(crossed.map(({ id, aerial }) => ({ id, aerial }))).toEqual([{ id: 1, aerial: true }]);
      wrapper.unmount();
    });

    it('tell a long route seen zoomed out about the areas it crosses: those around its points', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1)] } } as never);
      // zoomed out: the areas are hidden, those of the view are not loaded
      state.zoom = 9;
      const { wrapper, map } = await mountMap({ checkProtectionAreas: true, documents: [route] });
      // two moves before the answer (the map loads and fits the route at once): asked once
      map.extent = viewAround(6.8, 45.9, 40000);
      map.fire('moveend');
      map.fire('moveend');
      await flushPromises();
      expect(fetchData).toHaveBeenCalledTimes(1);
      // a few hundred metres around the point of the route, not the view
      const [west, south, east, north] = fetchData.mock.calls[0]![0];
      expect(west).toBeGreaterThan(6.79);
      expect(east).toBeLessThan(6.81);
      expect(south).toBeGreaterThan(45.89);
      expect(north).toBeLessThan(45.91);
      expect(wrapper.emitted('protection-areas-crossed')![0]![0]).toMatchObject([{ id: 1 }]);
      wrapper.unmount();
    });

    it('are shown one by one for the notice of the page: the outline and the card, gone with the card, the view kept if it can', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1), area(2)] } } as never);
      const { wrapper, map } = await mountMap({ checkProtectionAreas: true, documents: [route] });
      await moveTo(map, viewAround(6.8, 45.9, 3000));
      const shown = () => (map.data['protection-shown'] as FeatureCollection | undefined)?.features ?? [];
      const vm = wrapper.vm as unknown as { showProtectionAreas: (ids: number[]) => void };
      vm.showProtectionAreas([99]);
      expect(shown()).toHaveLength(0);

      const moves = map.cameras.length;
      vm.showProtectionAreas([2]);
      await flushPromises();
      // the layer was hidden
      expect(map.layout['protection-fill'].visibility).toBe('visible');
      // the document meets the area in the view: nothing moves
      expect(map.cameras).toHaveLength(moves);
      expect(shown()).toHaveLength(1);
      expect(wrapper.find('.protection-sheet').text()).toContain('area 2');

      // the user looks elsewhere: back to where the document meets the area, at the same zoom
      await moveTo(map, viewAround(7.5, 45.9, 3000));
      vm.showProtectionAreas([1]);
      await flushPromises();
      const camera = map.cameras.at(-1) as { center: number[]; zoom?: number };
      expect(camera.zoom).toBeUndefined();
      expect(camera.center[0]).toBeCloseTo(6.8);
      expect(shown()).toHaveLength(1);

      // too small to be seen: closer, until it takes a third of the view
      map.setZoom(8);
      vm.showProtectionAreas([1]);
      expect((map.cameras.at(-1) as { zoom: number }).zoom).toBeCloseTo(12 - Math.log2(3));
      // a tiny one: not that close, and never farther
      const fit = vi.spyOn(map, 'cameraForBounds').mockReturnValue({ center: [6.8, 45.9], zoom: 20 });
      vm.showProtectionAreas([1]);
      expect((map.cameras.at(-1) as { zoom: number }).zoom).toBe(15);
      // as the map is turned
      expect(fit).toHaveBeenCalledWith(expect.anything(), { bearing: map.getBearing() });
      await moveTo(map, viewAround(6.8, 45.9, 3000));
      map.setZoom(16);
      const closest = map.cameras.length;
      vm.showProtectionAreas([1]);
      expect(map.cameras).toHaveLength(closest);
      fit.mockRestore();

      vi.mocked(respecterCestProtegerService.identify).mockResolvedValue({ data: { results: [] } } as never);
      map.rendered = [];
      map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 7, lat: 46 }, originalEvent: {} });
      await flushPromises();
      expect(wrapper.find('.protection-sheet').exists()).toBe(false);
      expect(shown()).toHaveLength(0);
      wrapper.unmount();
    });

    it('are brought on the screen in 3D, where the extent holds places beside it', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1)] } } as never);
      const { wrapper, map } = await mountMap({ checkProtectionAreas: true, documents: [route], show3d: true });
      await moveTo(map, viewAround(6.8, 45.9, 3000));
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      Object.defineProperties(map.getContainer(), { clientWidth: { value: 600 }, clientHeight: { value: 400 } });
      const vm = wrapper.vm as unknown as { showProtectionAreas: (ids: number[]) => void };
      const place = vi.spyOn(map, 'project').mockReturnValue({ x: 300, y: 200 });
      const moves = map.cameras.length;
      vm.showProtectionAreas([1]);
      expect(map.cameras).toHaveLength(moves);
      place.mockReturnValue({ x: -50, y: 200 });
      vm.showProtectionAreas([1]);
      expect(map.cameras).toHaveLength(moves + 1);
      expect((map.cameras.at(-1) as { center: number[] }).center[0]).toBeCloseTo(6.8);
      wrapper.unmount();
    });

    it('hidden, are loaded once to tell the page about those of its view', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1)] } } as never);
      const { wrapper, map } = await mountMap({ checkProtectionAreas: true });
      await moveTo(map, viewAround(7.5, 45.9, 500));
      expect(wrapper.emitted('has-protection-area')).toHaveLength(1);
      expect(map.layout['protection-fill']?.visibility ?? 'none').toBe('none');

      // far away: nothing more to tell
      await moveTo(map, viewAround(6.5, 45.9, 500));
      expect(fetchData).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });

    it('are neither loaded nor shown zoomed out', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1)] } } as never);
      state.zoom = 10;
      const { wrapper, map } = await mountMap({ syncUrl: true }, SHOWN);
      await moveTo(map, viewAround(7.5, 45.9, 30000));
      expect(fetchData).not.toHaveBeenCalled();

      // zooming in loads them
      map.zoom = 11;
      await moveTo(map, viewAround(7.5, 45.9, 15000));
      expect(fetchData).toHaveBeenCalledTimes(1);
      // the layers hide them again when zooming out
      const minzoom = (id: string) =>
        (map.style.layers.find((candidate) => candidate.id === id) as Record<string, unknown>).minzoom;
      expect(['protection-fill', 'protection-line', 'protection-line-aerial'].map(minzoom)).toEqual([11, 11, 11]);
      wrapper.unmount();
    });

    it('are loaded once for the viewed extent and around it', async () => {
      fetchData.mockResolvedValue({ data: { results: [area(1)] } } as never);
      const { wrapper, map } = await mountMap({ syncUrl: true }, SHOWN);

      // the first view, then far away
      await moveTo(map, viewAround(7.5, 45.9, 5000));
      // a small move, then zooming in: already loaded
      await moveTo(map, viewAround(7.52, 45.9, 5000));
      await moveTo(map, viewAround(7.5, 45.9, 1000));

      expect(fetchData).toHaveBeenCalledTimes(2);
      expect(areas(map)).toHaveLength(1);
      expect(map.layout['protection-fill'].visibility).toBe('visible');
      wrapper.unmount();
    });

    it('are loaded again after a failure, and tell the page once', async () => {
      fetchData
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValue({ data: { results: [area(1), area(2, 6.801)] } } as never);
      const { wrapper, map } = await mountMap({ syncUrl: true, checkProtectionAreas: true }, SHOWN);
      // the first load, at the first view, fails
      await flushPromises();
      expect(wrapper.emitted('has-protection-area')).toBeUndefined();

      await moveTo(map, map.extent);
      await moveTo(map, map.extent);
      await moveTo(map, viewAround(7.5, 45.9, 500));

      expect(areas(map)).toHaveLength(2);
      expect(wrapper.emitted('has-protection-area')).toHaveLength(1);
      wrapper.unmount();
    });

    it('colour the areas by status, outline those that concern flying, and keep what concerns flying', async () => {
      const aerial = {
        ...area(1),
        name: 'Réserve naturelle nationale du Bout du Lac',
        practices: [3, 1],
        elevation: 300,
        rules: [{ code: 'DRONE-FORBIDDEN', name: 'D' }],
      };
      const grouse = { ...area(3, 6.802), name: 'Tétras lyre - hiver', practices: [7, 1] };
      fetchData.mockResolvedValue({
        data: { results: [aerial, { ...area(2, 6.801), practices: [1] }, grouse] },
      } as never);
      const { wrapper, map } = await mountMap({ syncUrl: true }, SHOWN);
      await moveTo(map, viewAround(6.8, 45.9, 500));

      const [first, second, third] = areas(map);
      // a reserve, with regulations: red; the area of a species: yellow
      expect(first.properties).toMatchObject({ aerial: true, status: 'regulated' });
      expect(second.properties).toMatchObject({ aerial: false, status: 'recommended' });
      expect(third.properties).toMatchObject({ aerial: false, status: 'recommended' });
      expect(JSON.parse(first.properties!.biodivData as string)).toMatchObject({
        kind: 'nature-reserve',
        status: 'regulated',
        practices: [3, 1],
        elevation: 300,
        rules: [{ code: 'DRONE-FORBIDDEN' }],
      });

      const layer = (id: string) =>
        map.style.layers.find((candidate) => candidate.id === id) as Record<string, unknown>;
      expect(layer('protection-line').filter).toEqual(['!=', ['get', 'aerial'], true]);
      expect(layer('protection-line-aerial')).toMatchObject({
        filter: ['==', ['get', 'aerial'], true],
        paint: { 'line-color': 'rgb(30, 30, 30)', 'line-width': 2.5 },
      });
      // the kind of a species stays in the card of the area
      expect(JSON.parse(third.properties!.biodivData as string)).toMatchObject({ kind: 'grouse' });
      expect(map.layout['protection-line-aerial'].visibility).toBe('visible');
      wrapper.unmount();
    });
  });

  describe('the card of a sensitive area', () => {
    const click = (map: FakeMap) =>
      map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: {} });
    const area = {
      layer: { id: 'protection-fill' },
      geometry: { type: 'Polygon' },
      properties: {
        biodivData: JSON.stringify({
          title: 'Réserve des Bauges',
          kind: 'nature-reserve',
          period: Array.from({ length: 12 }, (_, month) => month < 3),
          description: 'Texte',
          contact: 'Contact <b>OFB</b>',
          infoUrl: 'https://biodiv-sports.fr/area/1',
        }),
      },
    };

    it('tells the area under the pointer in a tooltip: its name, its status and its kind', async () => {
      vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
      // a mouse; a phone sends a mousemove with a tap: no tooltip there
      let mouse = false;
      const matchMedia = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        get matches() {
          return mouse && query.includes('hover');
        },
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
      try {
        const { wrapper, map } = await mountMap({ protectionAreasByDefault: true });
        const tooltip = () => wrapper.find('.protection-tooltip');
        const hover = async () => {
          map.fire('mousemove', {
            point: { x: 10, y: 10 },
            lngLat: { lng: 6.8, lat: 45.9 },
            originalEvent: { buttons: 0 },
          });
          await flushPromises();
        };
        map.rendered = [area];
        await hover();
        expect(tooltip().isVisible()).toBe(false);

        mouse = true;
        await hover();
        expect(tooltip().isVisible()).toBe(true);
        expect(tooltip().text()).toContain('Réserve des Bauges');
        expect(tooltip().text()).toContain('Regulated area · Nature reserve');
        expect(state.markers.some((marker) => marker.element === tooltip().element && marker.added)).toBe(true);
        // a click opens its card, without the tooltip over it
        click(map);
        await flushPromises();
        expect(tooltip().isVisible()).toBe(false);

        await hover();
        map.rendered = [];
        await hover();
        expect(tooltip().isVisible()).toBe(false);
        wrapper.unmount();
      } finally {
        window.matchMedia = matchMedia;
      }
    });

    it('keeps its tooltip inside the map, which clips it: aside near a side, below the pointer near the top', async () => {
      vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
      const matchMedia = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        matches: query.includes('hover'),
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
      try {
        const { wrapper, map } = await mountMap({ protectionAreasByDefault: true });
        const element = wrapper.find('.protection-tooltip').element as HTMLElement;
        Object.defineProperty(element, 'offsetWidth', { value: 200 });
        Object.defineProperty(element, 'offsetHeight', { value: 40 });
        Object.defineProperty(map.getContainer(), 'clientWidth', { value: 600 });
        const marker = state.markers.find((m) => m.element === element)!;
        const hover = async (x: number, y: number) => {
          map.fire('mousemove', { point: { x, y }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: { buttons: 0 } });
          await flushPromises();
        };
        map.rendered = [area];

        await hover(300, 300);
        expect(marker.offset).toEqual([0, -12]);
        // its half width (100) and a margin past the left side, its height above the top
        await hover(10, 10);
        expect(marker.offset).toEqual([94, 52]);
        await hover(590, 300);
        expect(marker.offset).toEqual([-94, -12]);
        wrapper.unmount();
      } finally {
        window.matchMedia = matchMedia;
      }
    });

    it('opens in the sheet of the map, in the place of that of a document, and can be dismissed by the user', async () => {
      vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
      const { wrapper, map } = await mountMap({ protectionAreasByDefault: true });
      map.rendered = [area];
      click(map);
      await flushPromises();
      const sheet = () => wrapper.find('.c2c-map > .protection-sheet');
      expect(sheet().exists()).toBe(true);
      expect(sheet().find('h2').text()).toBe('Réserve des Bauges');
      const card = sheet().text();
      // a nature reserve: a regulation
      expect(card).toContain('Regulated area');
      expect(card).toContain('Nature reserve');
      expect(card).toContain('Contact OFB');
      expect(card).toContain('Learn more');

      await sheet().find('button[aria-label="Close"]').trigger('click');
      expect(sheet().exists()).toBe(false);
      click(map);
      await flushPromises();
      expect(sheet().exists()).toBe(true);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await flushPromises();
      expect(sheet().exists()).toBe(false);
      click(map);
      await flushPromises();
      expect(sheet().exists()).toBe(true);

      // a click where there is no area closes it
      map.rendered = [];
      click(map);
      await flushPromises();
      expect(sheet().exists()).toBe(false);

      // and one an overlay takes before the documents (a station)
      map.rendered = [area];
      click(map);
      await flushPromises();
      expect(sheet().exists()).toBe(true);
      const station: MapPointerHandler = { priority: 40, onClick: () => true };
      (wrapper.vm as unknown as { addPointerHandler: (h: MapPointerHandler) => void }).addPointerHandler(station);
      click(map);
      await flushPromises();
      expect(sheet().exists()).toBe(false);
      wrapper.unmount();
    });

    it('hangs below a low map, the box of a document page, as the sheet of a document', async () => {
      let resized: (width: number, height: number) => void = () => {};
      const observer = globalThis.ResizeObserver;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(
            callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
          ) {
            resized = (width, height) =>
              callback([{ contentRect: { width, height }, target: document.createElement('div') }]);
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        vi.mocked(biodivSportsService.fetchData).mockResolvedValue({ data: { results: [] } } as never);
        const { wrapper, map } = await mountMap({ protectionAreasByDefault: true });
        resized(300, 300);
        map.rendered = [area];
        click(map);
        await flushPromises();
        expect(wrapper.find('.c2c-map > .protection-sheet').classes()).toContain('is-below');
        wrapper.unmount();
      } finally {
        vi.stubGlobal('ResizeObserver', observer);
      }
    });
  });

  describe('national layers far from the view', () => {
    const buttons = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper'], group = 0) =>
      wrapper.findAll('.ol-control-layer-switcher .layer-group')[group].findAll(':scope > .layer-button');
    const outsideTitles = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper'], group = 0) =>
      buttons(wrapper, group)
        .filter((button) => button.classes('outside'))
        .map((button) => button.text());
    const moveTo = async (map: FakeMap, extent: [number, number, number, number]) => {
      map.extent = extent;
      map.fire('moveend');
      await flushPromises();
    };
    // the greyed out ones are behind a tile of their row
    const showHidden = async (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) => {
      for (const tile of wrapper.findAll('.hidden-layers-tile[aria-expanded="false"]')) await tile.trigger('click');
    };
    // the layer chosen in a test is stored: not for the next one
    afterEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

    it('leave their row for one tile, which shows them again', async () => {
      const { wrapper } = await mountMap();
      const tile = () => wrapper.find('.hidden-layers-tile');
      const all = () => buttons(wrapper).map((button) => button.text());
      expect(tile().text()).toBe('7 hidden');
      expect(all()).not.toContain('ICGC raster (ca)');

      await tile().trigger('click');
      expect(tile().text()).toBe('Show less');
      expect(tile().attributes('aria-expanded')).toBe('true');
      expect(all()).toContain('ICGC raster (ca)');

      await tile().trigger('click');
      expect(all()).not.toContain('ICGC raster (ca)');
      wrapper.unmount();
    });

    it('are greyed out, still a choice, the world layers and the layer shown never', async () => {
      const { wrapper, map } = await mountMap();
      await showHidden(wrapper);
      // the Mont Blanc: France and Switzerland near, not Spain, Catalonia, Austria nor Great Britain
      expect(outsideTitles(wrapper)).toEqual([
        'IGN raster (es)',
        'IGN ortho (es)',
        'ICGC raster (ca)',
        'ICGC ortho (ca)',
        'Basemap (at)',
        'Basemap ortho (at)',
        'Ordnance Survey (uk)',
      ]);
      expect(outsideTitles(wrapper, 1)).toEqual([]);
      expect(
        buttons(wrapper)
          .find((button) => button.classes('outside'))!
          .attributes('title')
      ).toBe('Not available here');

      // Barcelona: Spain and Catalonia, France is too far
      await moveTo(map, [2.0, 41.3, 2.3, 41.5]);
      await showHidden(wrapper);
      expect(outsideTitles(wrapper)).toEqual([
        'IGN maps',
        'IGN ortho',
        'SwissTopo',
        'SwissTopo ortho',
        'Basemap (at)',
        'Basemap ortho (at)',
        'Ordnance Survey (uk)',
      ]);
      expect(outsideTitles(wrapper, 1)).toEqual(['IGN Slopes', 'SwissTopo Slopes']);

      // chosen all the same: shown, so not greyed out
      await buttons(wrapper)
        .find((button) => button.text() === 'SwissTopo')!
        .trigger('click');
      expect(selectedTitles(wrapper)[0]).toBe('SwissTopo');
      expect(map.layout.SwissTopo.visibility).toBe('visible');
      expect(outsideTitles(wrapper)).not.toContain('SwissTopo');

      // zoomed out over Europe: every layer applies
      await moveTo(map, [-10, 35, 20, 60]);
      expect(outsideTitles(wrapper)).toEqual([]);
      wrapper.unmount();
    });

    it('in the overseas departments, offer the IGN maps', async () => {
      const { wrapper, map } = await mountMap();
      // Réunion
      await moveTo(map, [55.4, -21.2, 55.6, -21.0]);
      await showHidden(wrapper);
      expect(outsideTitles(wrapper)).not.toContain('IGN maps');
      expect(outsideTitles(wrapper)).toContain('SwissTopo');
      wrapper.unmount();
    });

    it('without a network, are greyed out among the layers offered offline', async () => {
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { layer: 'swiss' } }));
      const { wrapper, map } = await mountMap(
        { documents: [{ ...route, areas: [{ document_id: 14067 }] }], rememberSettings: true },
        '/routes/1'
      );
      const offline = useOfflineStore();
      offline.savedDocs = [savedRoute({ OpenTopoMap: 15, SwissTopo: 16 })];
      offline.online = false;
      await flushPromises();
      expect(buttons(wrapper).map((button) => button.text())).toEqual(['OpenTopoMap', 'SwissTopo']);

      // shown: never greyed out, even far away
      await moveTo(map, [0.5, 42.6, 0.7, 42.8]);
      expect(outsideTitles(wrapper)).toEqual([]);

      await buttons(wrapper)[0].trigger('click');
      expect(selectedTitles(wrapper)[0]).toBe('OpenTopoMap');
      await showHidden(wrapper);
      expect(outsideTitles(wrapper)).toEqual(['SwissTopo']);

      // back near Switzerland
      await moveTo(map, [6.7, 45.8, 6.9, 46.0]);
      expect(outsideTitles(wrapper)).toEqual([]);
      offline.online = true;
      await flushPromises();
      wrapper.unmount();
    });

    it('in 3D, by the ground at the center of the view, not by the extent that reaches the horizon', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();

      // the center in Switzerland, the extent down to the Pyrenees
      await moveTo(map, [2, 44, 12, 49.4]);
      await showHidden(wrapper);
      expect(outsideTitles(wrapper)).toContain('IGN ortho (es)');
      expect(outsideTitles(wrapper)).not.toContain('SwissTopo ortho');
      expect(outsideTitles(wrapper)).not.toContain('Sentinel-2');

      // the same extent in 2D: Spain is in it
      await wrapper.find('.ol-control-3d button').trigger('click');
      await moveTo(map, [2, 44, 12, 49.4]);
      expect(outsideTitles(wrapper)).not.toContain('IGN ortho (es)');
      wrapper.unmount();
    });
  });

  describe('in 3D', () => {
    const outing = {
      document_id: 1,
      type: 'o',
      activities: ['hiking'],
      geometry: { geom: point(6.28, 45.9), geom_detail: line([6.28, 45.9], [6.29, 45.91]) },
      associations: { routes: [{ document_id: 7 }] },
    };
    const open3d = async (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) => {
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
    };
    const shownMarkers = () => state.markers.filter((marker) => marker.added && !marker.removed);
    // the layer chosen in a test is stored: not for the next one
    afterEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

    describe('the tracks of the overlays', () => {
      const hike = {
        document_id: 1,
        type: 'o',
        title: 'Hike',
        geometry: { geom_detail: line([6.8, 45.9], [6.81, 45.91]) },
      };
      const trackHit = {
        layer: { id: 'tracks-outing-line' },
        geometry: { type: 'LineString' },
        properties: { key: 'track:outing:1' },
      };
      const clickOn = (map: FakeMap, originalEvent: Record<string, unknown> = { pointerType: 'mouse' }) =>
        map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent });
      // the Outings overlay with its tracks drawn, then the view in 3D
      const show3dTracks = async (component: Component = C2cMap) => {
        vi.spyOn(c2c, 'getOutingsTracks').mockResolvedValue({ data: { documents: [hike], truncated: false } } as never);
        vi.spyOn(c2c, 'getOutingsHeatmap').mockResolvedValue({ data: { buckets: [] } } as never);
        const { wrapper } = await mount({ show3d: true }, component, '/');
        await flushPromises();
        const mounted = { wrapper, map: state.maps[state.maps.length - 1] };
        mounted.map.zoom = 15;
        await mounted.wrapper
          .findAll('.layer-button, .overlay-chip')
          .find((button) => button.text() === 'Outings')!
          .trigger('click');
        await flushPromises();
        await open3d(mounted.wrapper);
        return mounted;
      };

      it('opens the document of a track clicked, as in 2D', async () => {
        const { wrapper, map } = await show3dTracks();
        map.rendered = [trackHit];

        clickOn(map);
        await flushPromises();

        expect(wrapper.find('.map-document-sheet').exists()).toBe(true);
        expect(wrapper.find('.map-document-sheet').text()).toContain('Hike');
        wrapper.unmount();
      });

      it('lists what is under a finger, in the panel of the tracks', async () => {
        const { wrapper, map } = await show3dTracks();
        map.rendered = [trackHit];

        // a finger: the second tap of a double tap zooms, so the tap is waited for
        vi.useFakeTimers();
        clickOn(map, { pointerType: 'touch' });
        await vi.advanceTimersByTimeAsync(250);
        vi.useRealTimers();

        expect(wrapper.find('.ol-track-panel').isVisible()).toBe(true);
        expect(wrapper.find('.ol-track-panel').text()).toContain('Hike');
        expect(wrapper.find('.map-document-sheet:not(.ol-track-panel)').exists()).toBe(false);
        wrapper.unmount();
      });

      it('closes the list for a track the page is done with, not the sheet opened since', async () => {
        const Owner = defineComponent({
          setup: () => () =>
            h(
              C2cMap,
              { show3d: true },
              {
                'track-actions': ({ close }: { close: () => void }) => h('button', { class: 'done', onClick: close }),
              }
            ),
        });
        const { wrapper, map } = await show3dTracks(Owner);
        map.rendered = [trackHit];
        // one clock to the end: Vue drops the events older than their listener
        vi.useFakeTimers();
        const list = async () => {
          clickOn(map, { pointerType: 'touch' });
          await vi.advanceTimersByTimeAsync(250);
        };
        await list();
        const done = wrapper.get('.ol-track-panel .done').element as HTMLButtonElement;
        wrapper.findComponent(C2cMap).vm.openSheet({ ...route, document_id: 99 } as never);
        await flushPromises();
        done.click();
        await flushPromises();
        expect(wrapper.find('.map-document-sheet:not(.ol-track-panel)').exists()).toBe(true);

        await list();
        await wrapper.get('.ol-track-panel .done').trigger('click');
        expect(wrapper.find('.ol-track-panel').exists()).toBe(false);
        expect(wrapper.find('.map-document-sheet:not(.ol-track-panel)').exists()).toBe(false);
        vi.useRealTimers();
        wrapper.unmount();
      });

      it('does nothing for a click elsewhere, and leaves the markers their own clicks', async () => {
        const { wrapper, map } = await show3dTracks();
        const identify = vi.mocked(respecterCestProtegerService.identify);
        identify.mockClear();

        map.rendered = [];
        clickOn(map);
        await flushPromises();
        expect(wrapper.find('.map-document-sheet:not(.ol-track-panel)').exists()).toBe(false);
        expect(wrapper.find('.ol-track-panel').exists()).toBe(false);
        expect(identify).not.toHaveBeenCalled();

        // a marker over the track: its own click, not that of the track
        const marker = document.createElement('div');
        marker.className = 'map-3d-marker';
        map.rendered = [trackHit];
        clickOn(map, { pointerType: 'mouse', target: marker });
        await flushPromises();
        expect(wrapper.find('.map-document-sheet:not(.ol-track-panel)').exists()).toBe(false);
        wrapper.unmount();
      });
    });

    it('tilts the same map on the terrain, and goes back to the 2D view', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
      map.cameras.length = 0;
      map.zoom = 11;

      await open3d(wrapper);
      expect(map.terrain).toMatchObject({ source: 'terrain' });
      expect(map.pitch).toBe(60);
      expect(map.dragRotate.enabled).toBe(true);
      expect(map.layout['documents-3d'].visibility).toBe('visible');
      expect(map.layout['documents-icon'].visibility).toBe('none');
      expect(wrapper.find('.ol-control-3d').text()).toBe('2D');

      await wrapper.find('.ol-control-3d button').trigger('click');
      expect(map.terrain).toBeNull();
      expect(map.cameras.at(-1)).toMatchObject({ zoom: 11, pitch: 0, bearing: 0 });
      expect(map.dragRotate.enabled).toBe(false);
      expect(map.layout['documents-icon'].visibility).toBe('visible');
      wrapper.unmount();
    });

    it('opens the sheet of a waypoint marker clicked, as in 2D, or the waypoint in a new tab with ctrl', async () => {
      const hut = { document_id: 5, type: 'w', waypoint_type: 'hut', geometry: { geom: point(6.81, 45.91) } };
      const { wrapper } = await mountMap({
        documents: [{ ...route, associations: { waypoints: [hut] } }],
        show3d: true,
      });
      const push = vi.spyOn(wrapper.vm.$router, 'push');
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      vi.spyOn(c2c.waypoint as DocumentService, 'get').mockReturnValue(new ApiData(new Promise(() => {})));
      await open3d(wrapper);
      const element = shownMarkers()
        .map((marker) => marker.getElement())
        .find((element) => element.dataset.key === 'waypoints:w:5:point')!;
      // the disc of the 2D marker: the colour of its category (yellow: a hut of unknown category), translucent
      expect(element.querySelector<HTMLElement>('.map-3d-marker-body')!.style.backgroundColor).toBe(
        'rgba(201, 151, 0, 0.65)'
      );

      element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flushPromises();
      expect(push).not.toHaveBeenCalled();
      expect(wrapper.find('.document-sheet').exists()).toBe(true);
      expect(element.classList).toContain('is-highlighted');

      element.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
      expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/waypoints\/5$/), '_blank');
      await flushPromises();
      expect(wrapper.find('.document-sheet').exists()).toBe(false);
      expect(element.classList).not.toContain('is-highlighted');
      wrapper.unmount();
    });

    it('names a highlighted line with its label, a highlighted marker on itself only', async () => {
      const hut = { document_id: 5, type: 'w', waypoint_type: 'hut', geometry: { geom: point(6.81, 45.91) } };
      // a name to show: no label without one
      const title = 'Voie';
      const withLine = {
        ...route,
        title,
        geometry: { geom: point(6.8, 45.9), geom_detail: line([6.8, 45.9], [6.81, 45.91]) },
        associations: { waypoints: [hut] },
      };
      const other = { ...route, document_id: 2, title };
      const { wrapper } = await mountMap({ documents: [withLine, other], show3d: true });
      await open3d(wrapper);
      const labels = () =>
        shownMarkers()
          .map((marker) => marker.getElement())
          .filter((element) => element.classList.contains('c2c-map-label'));

      await wrapper.setProps({ highlightedDocument: withLine });
      await flushPromises();
      expect(labels().map((element) => element.textContent)).toEqual(['Voie']);

      await wrapper.setProps({ highlightedDocument: other });
      await flushPromises();
      expect(labels()).toHaveLength(0);
      const marker = shownMarkers()
        .map((marker) => marker.getElement())
        .find((element) => element.dataset.key === 'documents:r:2:point')!;
      expect(marker.classList).toContain('is-highlighted');
      wrapper.unmount();
    });

    describe('flyover', () => {
      const play = async (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) => {
        await wrapper.find('.ol-control-play button').trigger('click');
        await vi.waitFor(() => expect(wrapper.find('.map-flyover-progress:not([disabled])').exists()).toBe(true));
      };
      // the animation is driven by the tests
      const requestAnimationFrame = globalThis.requestAnimationFrame;
      beforeEach(() => {
        globalThis.requestAnimationFrame = () => 0;
      });
      afterEach(() => {
        globalThis.requestAnimationFrame = requestAnimationFrame;
      });

      it('is offered for the track of a single outing or route only', async () => {
        const routeTrack = { ...route, geometry: outing.geometry };
        for (const [documents, offered] of [
          [[outing], true],
          [[routeTrack], true],
          // no track, only a point
          [[route], false],
          [[{ ...outing, type: 'w' }], false],
          [[routeTrack, { ...routeTrack, document_id: 3 }], false],
          [[{ ...outing, geometry: { geom: point(6.28, 45.9) } }], false],
          [[outing, { ...outing, document_id: 2 }], false],
        ] as const) {
          const { wrapper } = await mountMap({ documents, show3d: true });
          expect(wrapper.find('.ol-control-play').exists()).toBe(offered);
          wrapper.unmount();
        }
        const { wrapper } = await mountMap({ documents: [outing] });
        expect(wrapper.find('.ol-control-play').exists()).toBe(false);
        wrapper.unmount();
      });

      it('opens the 3D view over the window, plays the track, and goes back to 2D', async () => {
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true });

        await play(wrapper);

        expect(map.terrain).toMatchObject({ source: 'terrain' });
        // no Fullscreen API in jsdom
        expect(wrapper.classes()).toContain('c2c-map--flyover');
        expect(wrapper.attributes('data-fullscreen')).toBe('window');
        expect(map.getLayer('flyover-played')).toBeTruthy();
        // the end of the played line, sent again at each frame (playedSplit)
        expect(map.getLayer('flyover-tip')).toBeTruthy();
        // the part not played yet: hidden (FLYOVER.showAhead)
        expect(map.getLayer('flyover-ahead')).toMatchObject({ layout: { visibility: 'none' } });
        expect(map.layout['documents-3d'].visibility).toBe('none');
        // the ground shadow of a whole flight: not over the track revealed as it is played
        expect(map.layout['flight-shadows'].visibility).toBe('none');
        expect(map.centerClampedToGround).toBe(false);
        // the track alone: no dot at the playhead
        expect(state.markers.some((marker) => marker.element?.className === 'map-flyover-head')).toBe(false);

        await wrapper.find('.map-flyover-close button').trigger('click');
        await flushPromises();

        expect(wrapper.find('.map-flyover').exists()).toBe(false);
        expect(map.getLayer('flyover-played')).toBeUndefined();
        expect(map.getLayer('flyover-tip')).toBeUndefined();
        expect(map.getSource('flyover-tip')).toBeUndefined();
        expect(map.centerClampedToGround).toBe(true);
        // the quality of the drawing as it was (map-3d-quality.ts)
        expect(map.pixelRatio).toBe(1);
        expect(map.lod).toBeNull();
        expect(map.terrain).toBeNull();
        expect(wrapper.classes()).not.toContain('c2c-map--flyover');
        wrapper.unmount();
      });

      it('stops following the position: the flyover moves the camera itself', async () => {
        let fix: PositionCallback = () => undefined;
        const geolocation = { watchPosition: vi.fn((ok: PositionCallback) => ((fix = ok), 1)), clearWatch: vi.fn() };
        Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });
        const { wrapper, map } = await mountMap({
          documents: [outing],
          show3d: true,
          showCenterOnGeolocation: true,
          followPosition: true,
        });
        await wrapper.find('.ol-control-center-on-geolocation button').trigger('click');
        fix({ coords: { longitude: 6.85, latitude: 45.9, accuracy: 20 } } as GeolocationPosition);

        await play(wrapper);
        const cameras = map.cameras.length;
        fix({ coords: { longitude: 6.86, latitude: 45.91, accuracy: 20 } } as GeolocationPosition);

        expect(geolocation.clearWatch).toHaveBeenCalledWith(1);
        expect(map.cameras.length).toBe(cameras);
        expect(wrapper.find('.ol-control-center-on-geolocation button').classes()).toContain('c2c-map-position-off');
        wrapper.unmount();
        Reflect.deleteProperty(navigator, 'geolocation');
      });

      it('keeps the 3D view it started from, with its camera', async () => {
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true });
        await open3d(wrapper);
        map.zoom = 12.5;

        await play(wrapper);
        await wrapper.find('.map-flyover-close button').trigger('click');
        await flushPromises();

        expect(map.terrain).toMatchObject({ source: 'terrain' });
        expect(map.cameras.at(-1)).toMatchObject({ zoom: 12.5, pitch: 60 });
        expect(map.layout['documents-3d'].visibility).toBe('visible');
        expect(map.layout['flight-shadows'].visibility).toBe('visible');
        wrapper.unmount();
      });

      it('flies over the orthophoto alone, without the slopes, and shows them again after', async () => {
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true });
        const [, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
        await slopesLayers.findAll(':scope > *')[1].trigger('click');
        expect(map.layout['IGN Slopes'].visibility).toBe('visible');

        await play(wrapper);
        expect(map.layout['IGN Slopes'].visibility).toBe('none');
        expect(map.layout.shading.visibility).toBe('none');
        expect(wrapper.find('.ol-attribution').html()).not.toContain('Geoportail');

        await wrapper.find('.map-flyover-close button').trigger('click');
        await flushPromises();
        expect(map.layout['IGN Slopes'].visibility).toBe('visible');
        wrapper.unmount();
      });

      it('has its full screen button over the window without the Fullscreen API (iPhone)', async () => {
        const { wrapper } = await mountMap({ documents: [outing] });
        const button = wrapper.find('.ol-full-screen button');
        await button.trigger('click');
        await flushPromises();
        expect(wrapper.attributes('data-fullscreen')).toBe('window');
        expect(wrapper.find('.ol-full-screen fa-icon-stub').attributes('icon')).toBe('xmark');

        await button.trigger('click');
        await flushPromises();
        expect(wrapper.attributes('data-fullscreen')).toBeUndefined();
        expect(wrapper.find('.ol-full-screen fa-icon-stub').attributes('icon')).toBe('expand');

        // the page left while in it
        await button.trigger('click');
        wrapper.unmount();
        expect(document.documentElement.hasAttribute('data-fullscreen-lock')).toBe(false);
      });

      it('plays in the full screen the map was already in, and leaves it so', async () => {
        const { wrapper } = await mountMap({ documents: [outing], show3d: true });
        const root = wrapper.element as HTMLElement;
        let fullscreenElement: Element | null = root;
        const requestFullscreen = vi.fn(() => Promise.resolve());
        const exitFullscreen = vi.fn(() => Promise.resolve());
        root.requestFullscreen = requestFullscreen;
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
        Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
        Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
        try {
          await play(wrapper);
          expect(requestFullscreen).not.toHaveBeenCalled();
          expect(wrapper.attributes('data-fullscreen')).not.toBe('window');
          await wrapper.find('.map-flyover-close button').trigger('click');
          await flushPromises();
          expect(exitFullscreen).not.toHaveBeenCalled();

          // the full screen left (Esc) while it plays: the flyover with it
          await play(wrapper);
          fullscreenElement = null;
          document.dispatchEvent(new Event('fullscreenchange'));
          await flushPromises();
          expect(wrapper.find('.map-flyover').exists()).toBe(false);
        } finally {
          for (const key of ['fullscreenElement', 'fullscreenEnabled', 'exitFullscreen']) {
            delete (document as unknown as Record<string, unknown>)[key];
          }
          wrapper.unmount();
        }
      });

      it('is not offered over a geometry being edited: the route of the outing edited', async () => {
        const routeTrack = { ...route, geometry: outing.geometry };
        const { wrapper } = await mountMap({ documents: [routeTrack], show3d: true });
        expect(wrapper.find('.ol-control-play').exists()).toBe(true);
        const geometry = { point: null, lines: [] };
        await wrapper.setProps({ edit: { geometry, pointEditable: false, linesEditable: true, key: 'new' } });
        await flushPromises();
        expect(wrapper.find('.ol-control-play').exists()).toBe(false);
        wrapper.unmount();
      });

      it('plays the track of a route, in several lines', async () => {
        const lines = {
          type: 'MultiLineString',
          coordinates: [
            [fromLonLat([6.28, 45.9]), fromLonLat([6.29, 45.91])],
            [fromLonLat([6.3, 45.92]), fromLonLat([6.31, 45.93])],
          ],
        };
        const variants = { ...route, geometry: { ...route.geometry, geom_detail: JSON.stringify(lines) } };
        const { wrapper, map } = await mountMap({ documents: [variants], show3d: true });
        await play(wrapper);

        // each line on its own: none drawn between them
        const ahead = map.data['flyover-ahead'] as { features: { geometry: { coordinates: unknown[] } }[] };
        expect(ahead.features[0].geometry.coordinates).toHaveLength(2);

        await wrapper.find('.map-flyover-close button').trigger('click');
        await flushPromises();
        expect(wrapper.find('.map-flyover').exists()).toBe(false);
        expect(map.terrain).toBeNull();
        wrapper.unmount();
      });

      it('shows the elevation profile over the bar when the track has elevations', async () => {
        // the outing of these tests: a track without elevation
        const { wrapper } = await mountMap({ documents: [outing], show3d: true });
        await play(wrapper);
        expect(wrapper.find('.map-flyover-profile').exists()).toBe(false);
        wrapper.unmount();

        const climb = {
          ...outing,
          geometry: {
            geom: point(6.28, 45.9),
            geom_detail: JSON.stringify({
              type: 'LineString',
              coordinates: [
                [...fromLonLat([6.28, 45.9]), 1200],
                [...fromLonLat([6.29, 45.91]), 1800],
              ],
            }),
          },
        };
        const withElevation = await mountMap({ documents: [climb], show3d: true });
        await play(withElevation.wrapper);
        const profile = withElevation.wrapper.find('.map-flyover-profile');
        expect(profile.exists()).toBe(true);
        // played and to come: the same path, cut at the playhead
        expect(profile.findAll('path').map((path) => path.attributes('d'))).toEqual([
          expect.stringMatching(/^M0,100 L0\.0,100\.0 .* L1000,100 Z$/),
          expect.stringMatching(/^M0,100 L0\.0,100\.0 .* L1000,100 Z$/),
        ]);
        withElevation.wrapper.unmount();
      });

      it('flies over the orthophoto of the outing, and gives the 3D view its layer back', async () => {
        const french = { ...outing, areas: [{ document_id: 14274 }] };
        const { wrapper, map } = await mountMap({ documents: [french], show3d: true });
        await open3d(wrapper);
        await wrapper
          .findAll('.layer-button, .overlay-chip')
          .find((button) => button.text() === 'SwissTopo ortho')!
          .trigger('click');
        await flushPromises();

        await play(wrapper);
        expect(map.layout['IGN ortho'].visibility).toBe('visible');
        expect(map.layout['SwissTopo ortho'].visibility).toBe('none');

        await wrapper.find('.map-flyover-close button').trigger('click');
        await flushPromises();
        expect(map.layout['SwissTopo ortho'].visibility).toBe('visible');
        expect(map.layout['IGN ortho'].visibility).toBe('none');
        wrapper.unmount();

        // far from the national orthophotos: the world one alone
        const himalaya = {
          ...outing,
          geometry: { geom: point(86.9, 27.9), geom_detail: line([86.9, 27.9], [86.92, 27.95]) },
        };
        const far = await mountMap({ documents: [himalaya], show3d: true });
        await play(far.wrapper);
        const orthos = ['IGN ortho', 'SwissTopo ortho', 'IGN ortho (es)', 'ICGC ortho (ca)', 'Basemap ortho (at)'];
        expect(orthos.filter((title) => far.map.layout[title]?.visibility === 'visible')).toEqual([]);
        expect(far.map.layout.world.visibility).toBe('visible');
        far.wrapper.unmount();
      });

      it('hides the overlays of the outings during the flyover, reads them again after it', async () => {
        const heatmap = vi
          .spyOn(c2c, 'getOutingsHeatmap')
          .mockResolvedValue({ data: { buckets: [{ x: 750000, y: 5760000, count: 3 }] } } as never);
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true });
        const outings = wrapper.findAll('.layer-button, .overlay-chip').find((button) => button.text() === 'Outings')!;
        await outings.trigger('click');
        await flushPromises();
        expect(map.layout['heatmap-outing'].visibility).toBe('visible');

        await play(wrapper);
        expect(map.layout['heatmap-outing'].visibility).toBe('none');
        const asked = heatmap.mock.calls.length;
        // the camera of the flyover: no request at each of its moves
        map.extent = [0, 40, 10, 50];
        map.fire('moveend');
        await new Promise((resolve) => setTimeout(resolve, 500));
        await flushPromises();
        expect(heatmap).toHaveBeenCalledTimes(asked);
        expect(map.layout['heatmap-outing'].visibility).toBe('none');

        await wrapper.find('.map-flyover-close button').trigger('click');
        await flushPromises();
        expect(heatmap.mock.calls.length).toBeGreaterThan(asked);
        expect(map.layout['heatmap-outing'].visibility).toBe('visible');
        wrapper.unmount();
      });

      it('hides the airspaces during the flyover, and keeps the choice of the user', async () => {
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true, airspacesOverlay: true });
        const yetix = useYetixStore();
        yetix.setShowAirspaces(true, false);
        await flushPromises();
        expect(map.layout['airspaces-fill'].visibility).toBe('visible');

        await play(wrapper);
        expect(map.layout['airspaces-fill'].visibility).toBe('none');
        expect(map.layout['airspaces-line'].visibility).toBe('none');
        expect(yetix.showAirspaces).toBe(true);

        await wrapper.find('.map-flyover-close button').trigger('click');
        await flushPromises();
        expect(map.layout['airspaces-fill'].visibility).toBe('visible');
        yetix.setShowAirspaces(false, false);
        wrapper.unmount();
      });

      it('leaves the filter of a list as it was: the box of the map, not that of the flyover', async () => {
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true }, '/outings?bbox=1,2,3,4');
        await open3d(wrapper);
        const router = wrapper.vm.$router;
        const replace = vi.spyOn(router, 'replace');
        const push = vi.spyOn(router, 'push');

        await play(wrapper);
        map.extent = [6, 45, 7, 46];
        map.fire('moveend');
        await flushPromises();

        expect(replace).not.toHaveBeenCalled();
        expect(push).not.toHaveBeenCalled();
        expect(map.data['filter-outline']).toEqual({ type: 'FeatureCollection', features: [] });
        wrapper.unmount();
      });

      it('drops the cursor of the elevation profile, also one still waiting for the terrain', async () => {
        const { wrapper } = await mountMap({ documents: [outing], show3d: true });
        await open3d(wrapper);
        const profileCursors = () =>
          state.markers.filter((marker) => marker.element?.style.width === '10px' && marker.added && !marker.removed);
        bus.emit('elevation_profile', { action: 'cursor_move', coord: fromLonLat([6.8, 45.9]) });
        await flushPromises();
        expect(profileCursors()).toHaveLength(1);

        // asked, then the flyover before the answer
        bus.emit('elevation_profile', { action: 'cursor_move', coord: fromLonLat([6.805, 45.905]) });
        await play(wrapper);

        expect(profileCursors()).toHaveLength(0);
        wrapper.unmount();
      });

      it('stays paused when paused during the move to the track', async () => {
        const frames: FrameRequestCallback[] = [];
        globalThis.requestAnimationFrame = (callback) => frames.push(callback);
        const runFrames = (time: number) => frames.splice(0).forEach((callback) => callback(time));
        const { wrapper } = await mountMap({ documents: [outing], show3d: true });
        await play(wrapper);
        const button = () => wrapper.find('.map-flyover-bar .map-flyover-button');

        // the move to the track started, then Play and Pause before its end
        runFrames(1000);
        await button().trigger('click');
        expect(button().attributes('aria-label')).toBe('Pause');
        await button().trigger('click');
        runFrames(1_000_000);
        runFrames(1_000_016);
        await flushPromises();

        expect(button().attributes('aria-label')).toBe('Play');
        wrapper.unmount();
      });

      it('cycles the speeds, seeks, and stops following the track on a move of the user', async () => {
        // the frames of the animation, run by the test
        const frames: FrameRequestCallback[] = [];
        globalThis.requestAnimationFrame = (callback) => frames.push(callback);
        const runFrames = () => frames.splice(0).forEach((callback) => callback(performance.now()));
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true });
        await play(wrapper);

        const speed = wrapper.find('.map-flyover-speed');
        const speeds = [];
        for (let i = 0; i < 4; i++) {
          speeds.push(speed.text());
          await speed.trigger('click');
        }
        expect(speeds).toEqual(['1×', '2×', '3×', '5×']);
        expect(speed.text()).toBe('1×');

        const playedPoints = () =>
          (map.data['flyover-played'] as { features: { geometry: { coordinates: unknown[][] } }[] }).features.flatMap(
            (feature) => feature.geometry.coordinates.flat()
          ).length;
        await wrapper.find('.map-flyover-progress').setValue('0');
        runFrames();
        const atStart = playedPoints();
        await wrapper.find('.map-flyover-progress').setValue('500');
        runFrames();
        expect(wrapper.find<HTMLInputElement>('.map-flyover-progress').element.value).toBe('500');
        // half of the track played
        expect(playedPoints()).toBeGreaterThan(atStart);

        expect(wrapper.find('.map-flyover-recenter').exists()).toBe(false);
        map.fire('dragstart', { originalEvent: new MouseEvent('mousedown') });
        await flushPromises();
        expect(wrapper.find('.map-flyover-recenter').exists()).toBe(true);
        // a move of the camera itself: not the user
        await wrapper.find('.map-flyover-recenter').trigger('click');
        map.fire('zoomstart', {});
        await flushPromises();
        expect(wrapper.find('.map-flyover-recenter').exists()).toBe(false);
        wrapper.unmount();
      });
    });

    it('goes back to the 2D view as the user left it: moved or not', async () => {
      const { wrapper } = await mountMap({ documents: [route], show3d: true });
      const isMovedByUser = () => (wrapper.vm as unknown as { isMovedByUser(): boolean }).isMovedByUser();
      const close = () => wrapper.find('.ol-control-3d button').trigger('click');

      // zoomed in 2D, then 3D and back without a move in 3D: still moved
      (state.maps.at(-1) as FakeMap).fire('movestart', { originalEvent: {} });
      await open3d(wrapper);
      expect(isMovedByUser()).toBe(false);
      await close();
      expect(isMovedByUser()).toBe(true);

      // an untouched 2D map stays untouched
      const untouched = await mountMap({ documents: [route], show3d: true });
      await open3d(untouched.wrapper);
      await untouched.wrapper.find('.ol-control-3d button').trigger('click');
      expect((untouched.wrapper.vm as unknown as { isMovedByUser(): boolean }).isMovedByUser()).toBe(false);
      wrapper.unmount();
      untouched.wrapper.unmount();
    });

    describe('when the window is resized', () => {
      // the size the observer of the map reports: its callback is kept to call it here
      let resized: (width: number) => void;
      // the stub of test-utils, back after these tests
      const observer = globalThis.ResizeObserver;
      beforeEach(() => {
        vi.stubGlobal(
          'ResizeObserver',
          class {
            constructor(
              callback: (entries: { contentRect: { width: number; height: number }; target: Element }[]) => void
            ) {
              resized = (width) =>
                callback([{ contentRect: { width, height: 600 }, target: document.createElement('div') }]);
            }
            observe() {}
            disconnect() {}
          }
        );
      });
      afterEach(() => vi.stubGlobal('ResizeObserver', observer));
      // the reset of the 3D view waits 200 ms
      const wait = () => new Promise((resolve) => setTimeout(resolve, 250));

      it('in 3D, refits the center and the zoom of an untouched map, keeping its tilt and bearing', async () => {
        const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
        await open3d(wrapper);
        map.bearing = 30;
        resized(800);
        map.cameras.length = 0;
        resized(700);
        await wait();
        // the fit sets the center and the zoom only: the pitch and the bearing it is given are those kept
        expect(map.cameras.at(-1)).toMatchObject({ center: expect.any(Array), zoom: expect.any(Number), padding: 50 });
        expect(map.pitch).toBe(60);
        expect(map.bearing).toBe(30);
        wrapper.unmount();
      });

      it('in 2D, refits the documents of an untouched map', async () => {
        const { wrapper, map } = await mountMap({ documents: [route] });
        resized(800);
        map.cameras.length = 0;
        resized(700);
        await wait();
        expect(map.cameras.at(-1)).toMatchObject({ center: expect.any(Array), zoom: expect.any(Number), padding: 50 });
        wrapper.unmount();
      });

      it('in 2D, keeps the view the user moved', async () => {
        const { wrapper, map } = await mountMap({ documents: [route] });
        map.fire('movestart', { originalEvent: {} });
        resized(800);
        map.cameras.length = 0;
        resized(700);
        await wait();
        expect(map.cameras).toHaveLength(0);
        wrapper.unmount();
      });

      it('keeps the view of a map that is the filter of the search, in 2D and in 3D', async () => {
        const { wrapper, map } = await mountMap(
          { documents: [route], show3d: true, forceFilter: true },
          '/routes?bbox=1,2,3,4'
        );
        resized(800);
        map.cameras.length = 0;
        resized(700);
        await wait();
        expect(map.cameras).toHaveLength(0);
        await open3d(wrapper);
        map.cameras.length = 0;
        resized(600);
        await wait();
        expect(map.cameras).toHaveLength(0);
        expect(map.pitch).toBe(60);
        wrapper.unmount();
      });

      it('keeps the 3D view the user moved', async () => {
        const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
        await open3d(wrapper);
        resized(800);
        map.fire('movestart', { originalEvent: {} });
        map.cameras.length = 0;
        resized(700);
        await wait();
        expect(map.cameras).toHaveLength(0);
        wrapper.unmount();
      });

      it('does not refit the 2D map when the 3D view is closed during the delay of a resize', async () => {
        const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
        await open3d(wrapper);
        resized(800);
        resized(700);
        await wrapper.find('.ol-control-3d button').trigger('click');
        const cameras = map.cameras.length;
        await wait();
        expect(map.cameras).toHaveLength(cameras);
        expect(map.pitch).toBe(0);
        wrapper.unmount();
      });

      it('keeps the 3D view the user moves during the delay of the reset', async () => {
        const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
        await open3d(wrapper);
        resized(800);
        map.cameras.length = 0;
        resized(700);
        map.fire('movestart', { originalEvent: {} });
        await wait();
        expect(map.cameras).toHaveLength(0);
        expect((wrapper.vm as unknown as { isMovedByUser(): boolean }).isMovedByUser()).toBe(true);
        wrapper.unmount();
      });
    });

    it('tilts the view with the rotation of the mouse (right button or Ctrl + drag)', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true });
      // MapLibre's default (true): with false, the mouse would only turn the view around the vertical
      expect(map.options.pitchWithRotate).not.toBe(false);
      wrapper.unmount();
    });

    it('keeps the button that pins the map to a side, the compass below it', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true, showPinToTopButton: true });

      await open3d(wrapper);

      expect(wrapper.find('.ol-control-pin-to-top').isVisible()).toBe(true);
      // one stack in the top left corner: the compass just after the pin button
      const stack = [...wrapper.find('.c2c-map-controls-top-left').element.children];
      const pin = stack.indexOf(wrapper.find('.ol-control-pin-to-top').element);
      expect(stack.indexOf(wrapper.find('.c2c-map-compass').element)).toBe(pin + 1);

      // the page fits the map to its documents once pinned: the 3D view stays tilted on them
      map.cameras.length = 0;
      await (wrapper.vm as unknown as { fitMapToDocuments(): Promise<unknown> }).fitMapToDocuments();
      // the fit moves the center and the zoom only: the tilt is kept
      expect(map.cameras.at(-1)).toMatchObject({ center: expect.any(Array), zoom: expect.any(Number), padding: 50 });
      expect(map.pitch).toBe(60);
      wrapper.unmount();
    });

    it('multiplies the protection areas onto the ground, not the slopes', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true, syncUrl: true }, SHOWN);
      expect(map.paint['Swiss tranquility zones']['raster-layer-blend']).toBe('normal');

      await open3d(wrapper);

      expect(map.paint['Swiss tranquility zones']).toMatchObject({
        'raster-opacity': 0.7,
        'raster-layer-blend': 'multiply',
      });
      expect(map.paint['protection-fill']).toMatchObject({
        // 0.4, and lighter for a large area
        'fill-opacity': ['case', ['==', ['get', 'large'], true], expect.closeTo(0.12), 0.4],
        'fill-layer-blend': 'multiply',
      });
      expect(map.paint['IGN Slopes']).toEqual({ 'raster-opacity': 0.4 });
      expect(map.getLayer('Expert slopes')).toMatchObject({ paint: { 'raster-layer-blend': 'multiply' } });
      wrapper.unmount();
    });

    it('keeps SwissTopo, drawn from its vector tiles, and gives the layer chosen in 3D back to 2D', async () => {
      const swissStyle = (raster?: boolean) => ({
        version: 8,
        glyphs: 'https://vectortiles.example/fonts/{fontstack}/{range}.pbf',
        sprite: [{ id: 'default', url: 'https://vectortiles.example/sprite' }],
        sources: {
          'base_v1.0.0': { type: 'vector', url: 'https://vectortiles.example/base.json' },
          ...(raster ? { swissimage: { type: 'raster', tiles: ['https://wmts.example/{z}/{x}/{y}.jpeg'] } } : {}),
        },
        layers: [
          { id: 'background', type: 'background' },
          ...(raster ? [{ id: 'swissimage', type: 'raster', source: 'swissimage' }] : []),
          { id: 'water', type: 'fill', source: 'base_v1.0.0', 'source-layer': 'water' },
          { id: 'peaks', type: 'symbol', source: 'base_v1.0.0', 'source-layer': 'mountain_peak' },
        ],
      });
      const fetch = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async (url) => Response.json(swissStyle(String(url).includes('imagerybasemap'))));
      const { wrapper, map } = await mountMap(
        { documents: [route], show3d: true, rememberSettings: true },
        '/routes/1/fr?layer=swiss'
      );
      const layerIds = () => map.style.layers.map((layer) => layer.id);

      await open3d(wrapper);

      // the raster map stays in 2D; in 3D, its vector tiles: the ground under our shading, the names over the slopes
      expect(selectedTitles(wrapper)[0]).toBe('SwissTopo');
      expect(map.layout.SwissTopo.visibility).toBe('none');
      expect(map.layout.world.visibility).toBe('visible');
      const ids = layerIds();
      expect(ids.indexOf('vector-ground')).toBeLessThan(ids.indexOf('shading'));
      expect(ids.indexOf('vector-water')).toBeLessThan(ids.indexOf('shading'));
      expect(ids.indexOf('vector-peaks')).toBeGreaterThan(ids.indexOf('SwissTopo Slopes'));
      expect(ids.indexOf('vector-peaks')).toBeLessThan(ids.indexOf('documents-3d'));
      expect(map.glyphs).toBe('https://vectortiles.example/fonts/{fontstack}/{range}.pbf');
      expect([...map.sprites.keys()]).toEqual(['default']);
      // no relief drawn on a vector map: our shading goes on with it
      expect(map.layout.shading.visibility).toBe('visible');

      // the orthophoto, with the names of swisstopo over it: the first map is removed
      await wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((button) => button.text() === 'SwissTopo ortho')!
        .trigger('click');
      await flushPromises();
      expect(map.layout['SwissTopo ortho'].visibility).toBe('visible');
      expect(map.layout.shading.visibility).toBe('none');
      expect(layerIds().filter((id) => id.startsWith('vector-'))).toEqual(['vector-water', 'vector-peaks']);
      expect(Object.keys(map.style.sources).filter((id) => id.startsWith('vector-'))).toEqual(['vector-base_v1.0.0']);

      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(map.layout['SwissTopo ortho'].visibility).toBe('visible');
      expect(layerIds().filter((id) => id.startsWith('vector-'))).toEqual([]);
      expect(map.sprites.size).toBe(0);
      wrapper.unmount();
      fetch.mockRestore();
    });

    it('goes back to the 2D layer after the orthophoto that 3D chose by itself, and stores nothing', async () => {
      const { wrapper, map } = await mountMap(
        { documents: [{ ...route, areas: [{ document_id: 14274 }] }], show3d: true, rememberSettings: true },
        '/routes/1/fr'
      );

      await open3d(wrapper);
      expect(map.layout['IGN ortho'].visibility).toBe('visible');
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(selectedTitles(wrapper)[0]).toBe('OpenTopoMap');
      expect(map.layout.OpenTopoMap.visibility).toBe('visible');
      expect(map.layout['IGN ortho'].visibility).toBe('none');
      expect(window.localStorage.getItem('DocumentMap.preferences')).toBeNull();
      wrapper.unmount();
    });

    it('keeps the category of a layer clicked in 3D, and shows its 2D layer back in 2D', async () => {
      const { wrapper, map } = await mountMap(
        { documents: [{ ...route, areas: [{ document_id: 14274 }] }], show3d: true, rememberSettings: true },
        '/routes/1/fr'
      );

      await open3d(wrapper);
      // the world orthophoto has no 2D layer: the orthophoto of the country in 2D
      await wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((button) => button.text() === 'Sentinel-2')!
        .trigger('click');
      await flushPromises();
      expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!).settings).toEqual({
        category: 'ortho',
      });
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(selectedTitles(wrapper)[0]).toBe('IGN ortho');
      expect(map.layout['IGN ortho'].visibility).toBe('visible');
      wrapper.unmount();
    });

    it('offers no relief layer in 3D', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true });

      await open3d(wrapper);
      expect(wrapper.findAll('.layer-button, .overlay-chip').map((button) => button.text())).not.toContain('Relief');
      expect(map.style.layers.map((layer) => layer.id)).not.toContain('relief');
      wrapper.unmount();
    });

    it('keeps the IGN maps in 3D, with no shading of ours over their own', async () => {
      const { wrapper, map } = await mountMap(
        { documents: [route], show3d: true, rememberSettings: true },
        '/routes/1/fr?layer=ign'
      );

      await open3d(wrapper);
      // the TOP 25 at every zoom, also far from the camera (small zooms)
      expect(map.layout['IGN maps'].visibility).toBe('none');
      expect(map.layout['IGN maps detail'].visibility).toBe('visible');
      expect(map.zoomRanges['IGN maps detail']).toEqual([0, 24]);
      expect(map.style.sources['IGN maps detail']).toMatchObject({ minzoom: 6, maxzoom: 16 });
      expect((map.style.sources['IGN maps detail'] as { tiles: string[] }).tiles[0]).toMatch(
        /^https:\/\/data\.geopf\.fr\/private\/wmts\?apikey=/
      );
      expect((map.style.sources['IGN maps detail'] as { tiles: string[] }).tiles[0]).toContain(
        'LAYER=GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN25TOUR&'
      );
      // a raster map with its own relief: our shading stays off
      expect(map.layout.shading.visibility).toBe('none');

      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(map.layout['IGN maps'].visibility).toBe('visible');
      expect(map.zoomRanges['IGN maps detail']).toEqual([12.5, 24]);
      wrapper.unmount();
    });

    it('shows the TOP 25 in 2D from z14 on and never the Plan IGN, which has no contour lines', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], rememberSettings: true }, '/routes/1/fr?layer=ign');

      expect(map.layout['IGN maps'].visibility).toBe('visible');
      expect(map.layout['IGN maps detail'].visibility).toBe('visible');
      expect(map.zoomRanges['IGN maps detail']).toEqual([12.5, 24]);
      expect(map.style.sources['IGN maps detail']).toMatchObject({ maxzoom: 16 });
      // the SCAN 100 stays under it, enlarged from its tiles of z13: no blank while the TOP 25 loads, or offline
      expect(map.zoomRanges['IGN maps']).toBeUndefined();
      expect(map.style.layers.find((layer) => layer.id === 'IGN maps')).not.toHaveProperty('maxzoom');
      expect(map.style.sources['IGN maps']).toMatchObject({ maxzoom: 13 });

      // another base layer: neither is left
      await wrapper
        .findAll('.layer-button')
        .find((button) => button.text() === 'OpenTopoMap')!
        .trigger('click');
      expect(map.layout['IGN maps'].visibility).toBe('none');
      expect(map.layout['IGN maps detail'].visibility).toBe('none');
      wrapper.unmount();
    });

    it('shows the orthophoto of the country of the documents when the 2D layer has no 3D one', async () => {
      const { wrapper, map } = await mountMap(
        { documents: [{ ...route, areas: [{ document_id: 14274 }] }], show3d: true, rememberSettings: true },
        '/routes/1/fr?layer=esri'
      );

      await open3d(wrapper);
      // not the IGN maps, also allowed in 3D
      expect(map.layout['IGN ortho'].visibility).toBe('visible');
      expect(map.layout['IGN maps'].visibility).toBe('none');
      wrapper.unmount();
    });

    it('leaves our shading off when it was turned off on a vector map', async () => {
      const fetch = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async () => Response.json({ version: 8, sources: {}, layers: [] }));
      const { wrapper, map } = await mountMap(
        { documents: [route], show3d: true, rememberSettings: true },
        '/routes/1/fr?layer=swiss'
      );
      const click = (title: string) =>
        wrapper
          .findAll('.layer-button, .overlay-chip')
          .find((button) => button.text() === title)!
          .trigger('click');

      await open3d(wrapper);
      await click('Shading');
      expect(map.layout.shading.visibility).toBe('none');
      await click('SwissTopo ortho');
      await click('Shading');
      await click('SwissTopo');
      await flushPromises();
      // turned on by hand: kept on the next map
      await click('SwissTopo ortho');
      expect(map.layout.shading.visibility).toBe('visible');
      wrapper.unmount();
      fetch.mockRestore();
    });

    it('shades the relief softly (igor), at 40% until its slider is moved', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], show3d: true });

      await open3d(wrapper);
      await wrapper
        .findAll('.layer-button, .overlay-chip')
        .find((button) => button.text() === 'Shading')!
        .trigger('click');

      expect(map.layout.shading.visibility).toBe('visible');
      expect(map.style.layers.find((layer) => layer.id === 'shading')).toMatchObject({
        paint: { 'hillshade-method': 'igor' },
      });
      expect(map.paint.shading).toEqual({ 'hillshade-exaggeration': 0.4 });
      wrapper.unmount();
    });

    it('also shows the waypoints of the routes of an outing, without another request', async () => {
      const get = vi.spyOn(c2c.route as DocumentService, 'get');
      const withWaypoints = {
        ...outing,
        associations: {
          ...outing.associations,
          route_waypoints: [waypoint(11, 'summit', 6.285), waypoint(12, 'access', 6.281), waypoint(13, 'virtual', 6.3)],
        },
      };
      const { wrapper, map } = await mountMap({ documents: [withWaypoints], show3d: true });

      await open3d(wrapper);

      expect(get).not.toHaveBeenCalled();
      // the virtual waypoint is left out, as on the 2D map
      expect(shownMarkers()).toHaveLength(2);
      expect(shownMarkers()[0].lngLat![0]).toBeCloseTo(6.285, 6);
      expect((map.data['documents-3d'] as FeatureCollection).features).toHaveLength(1);
      wrapper.unmount();
    });

    it('keeps the waypoints of the routes when the images of the outing are located', async () => {
      const located = reactive({
        ...outing,
        associations: {
          ...outing.associations,
          route_waypoints: [waypoint(11, 'summit', 6.285)],
          images: [] as unknown[],
        },
      });
      const { wrapper } = await mountMap({ documents: [located], show3d: true });
      await open3d(wrapper);
      expect(shownMarkers()).toHaveLength(1);

      located.associations.images.push({ document_id: 5, type: 'i', geometry: { geom: point(6.29, 45.9) } });
      await flushPromises();

      expect(shownMarkers().map((marker) => marker.lngLat![0])).toEqual(
        expect.arrayContaining([expect.closeTo(6.285, 6)])
      );
      wrapper.unmount();
    });

    describe('of a list of documents', () => {
      const pointOnly = { document_id: 2, type: 'o', activities: ['hiking'], geometry: { geom: point(6.5, 45.95) } };

      it('keeps the marker of a result without a track when another result has one', async () => {
        const { wrapper } = await mountMap({ documents: [outing, pointOnly], show3d: true });

        await open3d(wrapper);

        expect(shownMarkers()).toHaveLength(1);
        expect(shownMarkers()[0].lngLat![0]).toBeCloseTo(6.5, 6);
        wrapper.unmount();
      });

      it('keeps the filter on the extent of the map, with the box of what is seen', async () => {
        const { wrapper, map } = await mountMap({
          documents: [outing, pointOnly],
          show3d: true,
          showFilterControl: true,
        });
        await wrapper.find('#filter-documents-with-map').setValue(true);
        await open3d(wrapper);
        // right after the filter was turned on: the same step of the history
        const replace = vi.spyOn(wrapper.vm.$router, 'replace');

        expect(wrapper.find('.ol-control-use-map-as-filter').isVisible()).toBe(true);
        map.extent = [6, 45, 7, 46];
        map.fire('moveend');
        await flushPromises();

        expect(replace).toHaveBeenCalledWith({ query: { bbox: expect.stringMatching(/^\d+(,\d+){3}$/) } });
        wrapper.unmount();
      });

      it('filters in 3D with the box within the ground seen, its top lowered with the tilt', async () => {
        const { wrapper, map } = await mountMap({ documents: [outing], show3d: true, showFilterControl: true });
        await wrapper.find('#filter-documents-with-map').setValue(true);
        await open3d(wrapper);
        Object.defineProperties(map.getContainer(), { clientWidth: { value: 1000 }, clientHeight: { value: 500 } });
        // the ground seen: 5° deep, twice as wide at the top (far) as at the bottom (near)
        map.unproject = ([x, y]: [number, number]) => ({
          lng: ((x - 500) / 1000) * (1 + (500 - y) / 500),
          lat: (500 - y) / 100,
        });
        // right after the filter was turned on: the same step of the history
        const replace = vi.spyOn(wrapper.vm.$router, 'replace');
        const sent = () =>
          extentToLonLat(
            String((replace.mock.lastCall![0] as { query: LocationQueryRaw }).query.bbox)
              .split(',')
              .map(Number)
          );

        map.fire('moveend');
        await flushPromises();
        // tilted 60°: the top lowered by 15 / 40 of half the screen (y = 93.75), and as wide as the middle of what is
        // left, not as its top: the far corners left out
        [-0.703, 0, 0.703, 4.0625].forEach((value, i) => expect(sent()[i]).toBeCloseTo(value, 2));
        expect(map.data['filter-outline']).toMatchObject({ type: 'Polygon' });

        // tilted 80°: lowered further, by 35 / 40 (y = 218.75)
        map.pitch = 80;
        map.fire('moveend');
        await flushPromises();
        expect(sent()[3]).toBeCloseTo(2.8125, 2);
        wrapper.unmount();
      });

      it('goes back to 2D where it is, not to the view it left', async () => {
        const { wrapper, map } = await mountMap({ documents: [outing, pointOnly], show3d: true });
        map.zoom = 11;
        await open3d(wrapper);

        await wrapper.find('.ol-control-3d button').trigger('click');

        expect(map.cameras.at(-1)).toEqual({ pitch: 0, bearing: 0 });
        wrapper.unmount();
      });

      it('does not read the waypoints of the routes of its outings', async () => {
        const get = vi.spyOn(c2c.route as DocumentService, 'get');
        get.mockClear();
        const { wrapper } = await mountMap({ documents: [outing, pointOnly], show3d: true });

        await open3d(wrapper);

        expect(get).not.toHaveBeenCalled();
        wrapper.unmount();
      });
    });
  });

  describe('the position of the device', () => {
    type Watcher = { ok: PositionCallback; error: PositionErrorCallback };
    let watchers: Map<number, Watcher>;
    let geolocation: Record<string, ReturnType<typeof vi.fn>>;
    const positionError = (code: number) =>
      ({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }) as GeolocationPositionError;
    // a position given by the GPS to every watch
    const fix = (coords: Partial<GeolocationCoordinates>) =>
      [...watchers.values()].forEach(({ ok }) =>
        ok({ coords: { accuracy: 20, heading: null, speed: null, ...coords } } as GeolocationPosition)
      );
    const fail = (code: number) => [...watchers.values()].forEach(({ error }) => error(positionError(code)));
    const positionMarker = () => state.markers.find((marker) => marker.element?.classList.contains('c2c-map-position'));
    const button = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      wrapper.find('.ol-control-center-on-geolocation button');
    const mountFollowing = () => mountMap({ showCenterOnGeolocation: true, followPosition: true });

    beforeEach(() => {
      watchers = new Map();
      let next = 1;
      geolocation = {
        watchPosition: vi.fn((ok: PositionCallback, error: PositionErrorCallback) => {
          watchers.set(next, { ok, error });
          return next++;
        }),
        clearWatch: vi.fn((id: number) => watchers.delete(id)),
        getCurrentPosition: vi.fn((ok: PositionCallback) =>
          ok({ coords: { longitude: 6.85, latitude: 45.9 } } as GeolocationPosition)
        ),
      };
      Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
        callback(0);
        return 1;
      });
    });
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'geolocation');
      Reflect.deleteProperty(navigator, 'permissions');
    });

    it('centres the maps of the lists once, without following the position', async () => {
      const { wrapper, map } = await mountMap({ showCenterOnGeolocation: true });

      await button(wrapper).trigger('click');

      expect(geolocation.getCurrentPosition).toHaveBeenCalled();
      expect(geolocation.watchPosition).not.toHaveBeenCalled();
      expect(map.cameras.at(-1)).toEqual({ center: [6.85, 45.9], zoom: 12 });
      expect(positionMarker()).toBeUndefined();
      wrapper.unmount();
    });

    it('follows the position on the document map: a dot kept in the middle, its accuracy around it', async () => {
      const { wrapper, map } = await mountFollowing();
      map.zoom = 14;

      await button(wrapper).trigger('click');
      expect(button(wrapper).classes()).toContain('c2c-map-position-waiting');
      fix({ longitude: 6.85, latitude: 45.9, accuracy: 100 });
      await flushPromises();

      expect(button(wrapper).classes()).toContain('c2c-map-position-centred');
      expect(button(wrapper).attributes('aria-pressed')).toBe('true');
      expect(positionMarker()).toMatchObject({ lngLat: [6.85, 45.9], added: true });
      // not zoomed out to the zoom of a place
      expect(map.cameras.at(-1)).toEqual({ center: [6.85, 45.9], zoom: 14 });
      // 100 m at zoom 14, latitude 45.9: 2 × 100 / (40075016.686 × cos(45.9°) / (512 × 2^14)) pixels
      const accuracy = positionMarker()!.element!.firstElementChild as HTMLElement;
      expect(parseFloat(accuracy.style.width)).toBeCloseTo(59.9, 0);

      fix({ longitude: 6.86, latitude: 45.91 });
      expect(map.cameras.at(-1)).toMatchObject({ center: [6.86, 45.91] });
      wrapper.unmount();
    });

    it('stops keeping the position in the middle once the map is moved by hand, and draws how far it is', async () => {
      const { wrapper, map } = await mountFollowing();
      await button(wrapper).trigger('click');
      fix({ longitude: 6.85, latitude: 45.9 });
      await flushPromises();

      map.fire('movestart', { originalEvent: new MouseEvent('mousedown') });
      fix({ longitude: 6.85, latitude: 45.9 });
      await flushPromises();
      const cameras = map.cameras.length;
      fix({ longitude: 6.851, latitude: 45.9 });
      await flushPromises();

      expect(map.cameras.length).toBe(cameras);
      expect(button(wrapper).classes()).toContain('c2c-map-position-moved');
      // from the centre of the map (6.8, 45.9), to the edge of the dot
      const line = wrapper.find('.c2c-map-position-line line');
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((name) => Number(line.attributes(name)));
      expect([x1, y1, x2, y2].map(Math.round)).toEqual([6800, 45900, 6838, 45900]);
      expect(wrapper.find('.c2c-map-position-distance').text()).toBe('3,9 km');

      // the middle of the line out of the map: the distance near its centre, along the line
      Object.defineProperties(map.container, {
        clientWidth: { value: 10000, configurable: true },
        clientHeight: { value: 50000, configurable: true },
      });
      fix({ longitude: 26.8, latitude: 45.9 });
      await flushPromises();
      expect(wrapper.find('.c2c-map-position-distance').attributes('style')).toContain('left: 6840px');

      // centred again by the button: no line
      await button(wrapper).trigger('click');
      expect(button(wrapper).classes()).toContain('c2c-map-position-centred');
      expect(map.cameras.at(-1)).toMatchObject({ center: [26.8, 45.9] });
      expect(wrapper.find('.c2c-map-position-line').exists()).toBe(false);
      wrapper.unmount();
    });

    it('stops following the position at a tap on the button, or when the map goes', async () => {
      const { wrapper } = await mountFollowing();
      await button(wrapper).trigger('click');
      fix({ longitude: 6.85, latitude: 45.9 });
      await flushPromises();

      await button(wrapper).trigger('click');

      expect(geolocation.clearWatch).toHaveBeenCalledWith(1);
      expect(positionMarker()!.removed).toBe(true);
      expect(button(wrapper).classes()).toContain('c2c-map-position-off');

      await button(wrapper).trigger('click');
      wrapper.unmount();
      expect(geolocation.clearWatch).toHaveBeenCalledWith(2);
    });

    it('shows the direction of the compass, else that of the movement when fast enough', async () => {
      const { wrapper } = await mountFollowing();
      await button(wrapper).trigger('click');
      fix({ longitude: 6.85, latitude: 45.9, heading: 90, speed: 0.5 });
      await flushPromises();
      const marker = positionMarker()!;
      // too slow: the direction of the GPS is noise
      expect(marker.element!.classList.contains('with-heading')).toBe(false);

      fix({ longitude: 6.85, latitude: 45.9, heading: 90, speed: 1.5 });
      expect(marker.element!.classList.contains('with-heading')).toBe(true);
      expect(marker.rotation).toBe(90);

      // alpha goes counterclockwise from the north
      window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), { alpha: 300, absolute: true }));
      expect(marker.rotation).toBe(60);
      // the relative one says nothing of the north
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 10, absolute: false }));
      expect(marker.rotation).toBe(60);
      // iOS
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), { webkitCompassHeading: 200 }));
      expect(marker.rotation).toBe(200);

      wrapper.unmount();
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), { webkitCompassHeading: 10 }));
      expect(marker.rotation).toBe(200);
    });

    it('crosses the icon out when the location is refused, and says how to allow it', async () => {
      const { wrapper } = await mountFollowing();
      await button(wrapper).trigger('click');

      fail(1);
      await flushPromises();

      expect(button(wrapper).classes()).toEqual(
        expect.arrayContaining(['c2c-map-position-off', 'c2c-map-position-blocked'])
      );
      expect(document.body.textContent).toContain('Location refused');
      // a tap tries again: allowed since, the icon is no longer crossed out
      await button(wrapper).trigger('click');
      fix({ longitude: 6.85, latitude: 45.9 });
      await flushPromises();
      expect(button(wrapper).classes()).not.toContain('c2c-map-position-blocked');
      wrapper.unmount();
    });

    it('crosses the icon out at once when the browser says the location is refused to the site', async () => {
      Object.defineProperty(navigator, 'permissions', {
        value: { query: vi.fn().mockResolvedValue({ state: 'denied', addEventListener: vi.fn() }) },
        configurable: true,
      });
      const { wrapper } = await mountFollowing();

      expect(button(wrapper).classes()).toContain('c2c-map-position-blocked');
      wrapper.unmount();
    });

    it('keeps following through a weak signal once the position is known, not before', async () => {
      const { wrapper } = await mountFollowing();
      await button(wrapper).trigger('click');
      fail(2);
      await flushPromises();
      expect(button(wrapper).classes()).toContain('c2c-map-position-off');

      await button(wrapper).trigger('click');
      fix({ longitude: 6.85, latitude: 45.9 });
      fail(2);
      await flushPromises();
      expect(button(wrapper).classes()).toContain('c2c-map-position-centred');
      wrapper.unmount();
    });

    describe('the camera view', () => {
      const routeWithLine = {
        document_id: 1,
        type: 'r',
        geometry: { geom: point(6.8, 45.9), geom_detail: line([6.8, 45.9], [6.81, 45.91]) },
      };
      const mountCamera = (props: Record<string, unknown> = {}) =>
        mountMap({
          showCenterOnGeolocation: true,
          followPosition: true,
          show3d: true,
          documents: [routeWithLine],
          ...props,
        });
      const cameraButton = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
        wrapper.find('.ol-control-camera button');
      const follow = async (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) => {
        await button(wrapper).trigger('click');
        fix({ longitude: 6.85, latitude: 45.9 });
        await flushPromises();
      };

      beforeEach(() => {
        // a touch screen with a camera
        Object.defineProperty(window, 'ontouchstart', { value: null, configurable: true });
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
      });
      afterEach(() => {
        Reflect.deleteProperty(window, 'ontouchstart');
        Reflect.deleteProperty(navigator, 'mediaDevices');
      });

      it('is offered while the position is followed, online, on a touch screen with a camera', async () => {
        const { wrapper } = await mountCamera();
        expect(cameraButton(wrapper).exists()).toBe(false);

        await follow(wrapper);
        expect(cameraButton(wrapper).exists()).toBe(true);

        // no network: no terrain, no names
        const offline = useOfflineStore();
        offline.online = false;
        await flushPromises();
        expect(cameraButton(wrapper).exists()).toBe(false);
        offline.online = true;
        await flushPromises();
        expect(cameraButton(wrapper).exists()).toBe(true);

        // following stopped
        await button(wrapper).trigger('click');
        await flushPromises();
        expect(cameraButton(wrapper).exists()).toBe(false);
        wrapper.unmount();
      });

      it('is not offered without a camera, nor without the 3D terrain', async () => {
        Reflect.deleteProperty(navigator, 'mediaDevices');
        const { wrapper } = await mountCamera();
        await follow(wrapper);
        expect(cameraButton(wrapper).exists()).toBe(false);
        wrapper.unmount();

        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
        const { wrapper: without3d } = await mountCamera({ show3d: false });
        await follow(without3d);
        expect(cameraButton(without3d).exists()).toBe(false);
        without3d.unmount();
      });

      it('opens from the position followed, with the lines of the document, the position given as it moves', async () => {
        const { wrapper } = await mountCamera();
        await follow(wrapper);

        await cameraButton(wrapper).trigger('click');
        await flushPromises();
        const view = () => wrapper.find('.camera-view-stub');
        expect(JSON.parse(view().attributes('data-position')!)).toEqual([6.85, 45.9]);
        const [[start, end]] = JSON.parse(view().attributes('data-lines')!) as [number, number][][];
        expect(start[0]).toBeCloseTo(6.8, 6);
        expect(end[1]).toBeCloseTo(45.91, 6);
        // over the whole window (no Fullscreen API in jsdom)
        expect(wrapper.attributes('data-fullscreen')).toBe('window');

        fix({ longitude: 6.86, latitude: 45.91 });
        await flushPromises();
        expect(JSON.parse(view().attributes('data-position')!)).toEqual([6.86, 45.91]);

        wrapper.findComponent({ name: 'CameraView' }).vm.$emit('close');
        await flushPromises();
        expect(view().exists()).toBe(false);
        expect(wrapper.attributes('data-fullscreen')).not.toBe('window');
        wrapper.unmount();
      });

      it('is given the waypoints of the route, or of the routes of an outing, each once', async () => {
        const hut = { ...waypoint(5, 'hut', 6.81), document_id: 5 };
        const access = { ...waypoint(6, 'access', 6.79), document_id: 6 };
        const outing = {
          ...routeWithLine,
          type: 'o',
          associations: { waypoints: [hut], route_waypoints: [hut, access] },
        };
        const { wrapper } = await mountCamera({ documents: [outing] });
        await follow(wrapper);
        await cameraButton(wrapper).trigger('click');
        await flushPromises();
        expect(JSON.parse(wrapper.find('.camera-view-stub').attributes('data-waypoints')!)).toEqual([5, 6]);
        wrapper.unmount();
      });

      it('is not offered on a waypoint', async () => {
        const { wrapper } = await mountCamera({ documents: [{ ...routeWithLine, type: 'w' }] });
        await follow(wrapper);
        expect(cameraButton(wrapper).exists()).toBe(false);
        wrapper.unmount();
      });

      it('closes once the position is no longer followed, not offline', async () => {
        const { wrapper } = await mountCamera();
        await follow(wrapper);
        await cameraButton(wrapper).trigger('click');
        await flushPromises();
        const view = () => wrapper.find('.camera-view-stub');

        // the terrain read stays good without the network
        useOfflineStore().online = false;
        await flushPromises();
        expect(view().exists()).toBe(true);
        useOfflineStore().online = true;

        // the location refused meanwhile
        fail(1);
        await flushPromises();
        expect(view().exists()).toBe(false);
        expect(wrapper.attributes('data-fullscreen')).not.toBe('window');
        wrapper.unmount();
      });

      it('closes when the 3D view opens (by the keyboard, under the camera view)', async () => {
        const { wrapper } = await mountCamera();
        await follow(wrapper);
        await cameraButton(wrapper).trigger('click');
        await flushPromises();
        expect(wrapper.find('.camera-view-stub').exists()).toBe(true);

        await wrapper.find('.ol-control-3d button').trigger('click');
        await flushPromises();
        expect(wrapper.find('.camera-view-stub').exists()).toBe(false);
        wrapper.unmount();
      });

      it.each(['close', 'show'])('leaves the window on %s with the sheet of a summit open (iPhone)', async (event) => {
        const { wrapper } = await mountCamera();
        await follow(wrapper);
        await cameraButton(wrapper).trigger('click');
        await flushPromises();
        expect(wrapper.attributes('data-fullscreen')).toBe('window');

        stepBack.mockReturnValue(true);
        try {
          wrapper.findComponent({ name: 'CameraView' }).vm.$emit(event, [6.9, 46]);
          await flushPromises();
          expect(wrapper.find('.camera-view-stub').exists()).toBe(false);
          expect(wrapper.attributes('data-fullscreen')).toBeUndefined();
          expect(document.documentElement.hasAttribute('data-fullscreen-lock')).toBe(false);
        } finally {
          stepBack.mockReturnValue(false);
          wrapper.unmount();
        }
      });

      it('shows a peak on the map once the full screen of the camera view is left, not the documents', async () => {
        const { wrapper, map } = await mountCamera();
        const root = wrapper.element as HTMLElement;
        let fullscreenElement: Element | null = null;
        const change = (element: Element | null) => {
          fullscreenElement = element;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        };
        root.requestFullscreen = vi.fn(() => change(root));
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
        Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
        Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: vi.fn(() => change(null)) });
        try {
          await follow(wrapper);
          await cameraButton(wrapper).trigger('click');
          await flushPromises();
          expect(fullscreenElement).toBe(root);

          // Escape leaves the full screen: the sheet of a summit closed first, the view kept over the window
          stepBack.mockReturnValueOnce(true);
          await change(null);
          await flushPromises();
          expect(wrapper.find('.camera-view-stub').exists()).toBe(true);
          expect(wrapper.attributes('data-fullscreen')).toBe('window');

          wrapper.findComponent({ name: 'CameraView' }).vm.$emit('show', [6.9, 46]);
          await flushPromises();
          // after the resize of the map out of the full screen, where the documents were fitted
          await new Promise((resolve) => setTimeout(resolve, 0));
          expect(fullscreenElement).toBeNull();
          expect(map.cameras.at(-1)).toMatchObject({ center: [6.9, 46] });
        } finally {
          for (const key of ['fullscreenElement', 'fullscreenEnabled', 'exitFullscreen']) {
            delete (document as unknown as Record<string, unknown>)[key];
          }
          wrapper.unmount();
        }
      });

      it('shows a peak on the map, no longer following the position there, or opens its page', async () => {
        const { wrapper, map } = await mountCamera();
        await follow(wrapper);
        await cameraButton(wrapper).trigger('click');
        await flushPromises();

        wrapper.findComponent({ name: 'CameraView' }).vm.$emit('show', [6.9, 46]);
        await flushPromises();
        expect(wrapper.find('.camera-view-stub').exists()).toBe(false);
        expect(map.cameras.at(-1)).toMatchObject({ center: [6.9, 46] });
        expect(button(wrapper).classes()).toContain('c2c-map-position-moved');

        // not followed: the router of the specs has no page of a waypoint
        const push = vi.spyOn(wrapper.vm.$router, 'push').mockResolvedValue(undefined);
        await cameraButton(wrapper).trigger('click');
        await flushPromises();
        wrapper.findComponent({ name: 'CameraView' }).vm.$emit('open', 42);
        await flushPromises();
        expect(push).toHaveBeenCalledWith({ name: 'waypoint', params: { id: 42 } });
        expect(wrapper.find('.camera-view-stub').exists()).toBe(false);
        wrapper.unmount();
      });
    });
  });
});

// jsdom measures no map: a small one, its layer panel a dialog over the page
describe('C2cMap layer panel', () => {
  const panel = () => document.querySelector<HTMLElement>('.ol-control-layer-switcher')!;
  const isOpen = () => panel().style.display !== 'none';
  const open = async () => {
    const { wrapper } = await mountMap();
    await wrapper.get('.ol-control-layer-switcher-button button').trigger('click');
    await flushPromises();
    return wrapper;
  };
  let wrapper: Awaited<ReturnType<typeof open>>;
  // an open panel listens to the document: unmounted, not only removed from it
  afterEach(() => wrapper.unmount());

  it('opens as a dialog over the page, closes on Esc with the focus back on the layers button', async () => {
    wrapper = await open();
    expect(panel().parentElement).toBe(document.body);
    expect(document.activeElement).toBe(panel());

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get('.ol-control-layer-switcher-button button').element);
  });

  it('closes on a click outside it, not in it', async () => {
    wrapper = await open();
    const pointerDown = (element: Element) => element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    pointerDown(panel().querySelector('.layer-button')!);
    await flushPromises();
    expect(isOpen()).toBe(true);

    pointerDown(document.querySelector('.ol-control-layer-switcher-backdrop')!);
    await flushPromises();
    expect(isOpen()).toBe(false);
  });

  it.each([
    ['on a phone', 375, true],
    ['not above the dialog of a larger window', 1024, false],
  ])('scrolls the page to show the map above the panel %s', async (_, width, scrolls) => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    const innerWidth = window.innerWidth;
    vi.stubGlobal('innerWidth', width);
    // the map above the window: the user sees its layers button only
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -100, width, 200));

    wrapper = await open();

    expect(scrollBy.mock.calls.length > 0).toBe(scrolls);
    if (scrolls) expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: -100 }));
    rect.mockRestore();
    scrollBy.mockRestore();
    vi.stubGlobal('innerWidth', innerWidth);
  });

  it('gives its base maps and its slopes a row of their own, scrolled sideways on a phone', async () => {
    wrapper = await open();
    const rows = [...panel().querySelectorAll('.layer-group--row')];
    expect(rows.map((row) => row.previousElementSibling!.textContent!.trim())).toEqual([
      expect.stringContaining('Base layer'),
      'Slopes',
    ]);
  });
});

describe('C2cMap edition of a geometry', () => {
  const editLayers = (map: FakeMap) => map.style.layers.filter((layer) => layer.id.startsWith('edit-'));
  const emptyEdit = { geometry: { point: null, lines: [] }, pointEditable: false, linesEditable: true, key: 'new' };
  // a click at a longitude, latitude (a pixel is a thousandth of a degree in the mock)
  const click = (map: FakeMap, lng: number, lat: number) =>
    map.fire('click', { point: { x: lng * 1000, y: lat * 1000 }, lngLat: { lng, lat }, originalEvent: {} });

  it('creates the editor, with its layers, when it is given a geometry to edit', async () => {
    const { wrapper, map } = await mountMap();
    expect(editLayers(map)).toEqual([]);

    await wrapper.setProps({ edit: emptyEdit });
    await flushPromises();

    expect(editLayers(map).length).toBeGreaterThan(0);
    expect(wrapper.find('.map-edit-toolbar').exists()).toBe(true);
    wrapper.unmount();
  });

  it('starts a new edition, its history included, when the key changes with the same geometry', async () => {
    const { wrapper, map } = await mountMap({ edit: emptyEdit });
    click(map, 6.8, 45.9);
    const echoed = (wrapper.emitted('edit')![0] as [EditGeometry])[0];
    await wrapper.setProps({ edit: { ...emptyEdit, geometry: echoed } });
    await flushPromises();
    expect(wrapper.find('button[aria-label^="Undo"]').attributes('disabled')).toBeUndefined();

    await wrapper.setProps({ edit: { ...emptyEdit, geometry: echoed, key: 'other' } });
    await flushPromises();

    expect(wrapper.find('button[aria-label^="Undo"]').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('shows the label of a button under the mouse at once, in the hint', async () => {
    const { wrapper } = await mountMap({ edit: emptyEdit });
    const help = wrapper.find('button[aria-label="Help"]');

    await help.trigger('mouseover');
    expect(wrapper.find('.map-edit-hint').text()).toBe('Help');

    await help.trigger('mouseout');
    expect(wrapper.text()).not.toContain('Help');
    wrapper.unmount();
  });

  it('removes the editor when there is no longer anything to edit', async () => {
    const { wrapper, map } = await mountMap({ edit: emptyEdit });
    expect(editLayers(map).length).toBeGreaterThan(0);

    await wrapper.setProps({ edit: null });
    await flushPromises();

    expect(editLayers(map)).toEqual([]);
    expect(wrapper.find('.map-edit-toolbar').exists()).toBe(false);
    wrapper.unmount();
  });

  it('tells of each change of the geometry, which the clicks edit', async () => {
    const { wrapper, map } = await mountMap({ edit: emptyEdit });

    click(map, 6.8, 45.9);
    click(map, 6.9, 45.9);

    const changes = wrapper.emitted('edit') as [{ lines: number[][][] }][];
    expect(changes).toHaveLength(2);
    expect(changes[1][0].lines[0].map(([lon, lat]) => [lon, lat])).toEqual([
      [6.8, 45.9],
      [6.9, 45.9],
    ]);
    wrapper.unmount();
  });

  it('does not open the documents clicked while editing', async () => {
    const { wrapper, map } = await mountMap({ documents: [route], edit: emptyEdit });
    const push = vi.spyOn(wrapper.vm.$router, 'push');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    map.rendered = [
      { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:1:point' } },
    ];

    click(map, 6.8, 45.9);
    await flushPromises();

    expect(wrapper.find('.document-sheet').exists()).toBe(false);
    expect(push).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(map.queried).toEqual([]);
    wrapper.unmount();
  });

  it('opens the documents once the drawing is over, where the edition is a tool of the page', async () => {
    const { wrapper, map } = await mountMap({
      documents: [route, { ...route, document_id: 2 }],
      edit: emptyEdit,
      editClosable: true,
    });
    map.rendered = [
      { layer: { id: 'documents-icon' }, geometry: { type: 'Point' }, properties: { key: 'documents:r:1:point' } },
    ];
    click(map, 6.8, 45.9);
    click(map, 6.9, 45.9);
    await flushPromises();
    expect(wrapper.find('.document-sheet').exists()).toBe(false);

    const draw = wrapper.find('.map-edit-toolbar button[aria-label^="Draw"]');
    await draw.trigger('click');
    // a position of the track is still the editor's
    click(map, 6.8, 45.9);
    await flushPromises();
    expect(wrapper.find('.document-sheet').exists()).toBe(false);
    // this one unselects it
    click(map, 6.85, 45.95);
    await flushPromises();
    expect(wrapper.find('.document-sheet').exists()).toBe(false);

    click(map, 6.85, 45.95);
    await flushPromises();
    expect(wrapper.find('.document-sheet').exists()).toBe(true);
    expect(wrapper.emitted('edit')).toHaveLength(2);

    // drawing again: the sheet goes
    await draw.trigger('click');
    await flushPromises();
    expect(wrapper.find('.document-sheet').exists()).toBe(false);
    wrapper.unmount();
  });

  it('undoes with the Undo button, and ends with Done', async () => {
    const { wrapper, map } = await mountMap({ edit: emptyEdit, editClosable: true });
    click(map, 6.8, 45.9);
    await flushPromises();

    await wrapper.find('button[aria-label^="Undo"]').trigger('click');
    expect(wrapper.emitted('edit')).toHaveLength(2);
    expect((wrapper.emitted('edit')![1] as [{ lines: unknown[][] }])[0].lines.flat()).toEqual([]);

    await wrapper.find('button.is-done').trigger('click');
    expect(wrapper.emitted('edit-end')).toHaveLength(1);
    wrapper.unmount();
  });

  describe('in 3D', () => {
    const open3d = async (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) => {
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
    };

    it('keeps the editor, its toolbar and its drawing', async () => {
      const { wrapper, map } = await mountMap({ edit: emptyEdit, show3d: true });
      click(map, 6.8, 45.9);

      await open3d(wrapper);
      click(map, 6.9, 45.9);

      expect(wrapper.find('.map-edit-toolbar').exists()).toBe(true);
      expect((wrapper.emitted('edit')!.at(-1) as [EditGeometry])[0].lines[0]).toHaveLength(2);
      expect(wrapper.find('.c2c-map--editing').exists()).toBe(true);
      wrapper.unmount();
    });

    it('stays where the user draws, when 3D opens and closes', async () => {
      const { wrapper, map } = await mountMap({ documents: [route], edit: emptyEdit, show3d: true });
      map.cameras.length = 0;

      await open3d(wrapper);
      expect(map.cameras).toEqual([{ pitch: 60 }]);

      await wrapper.find('.ol-control-3d button').trigger('click');
      expect(map.cameras.at(-1)).toEqual({ bearing: 0, pitch: 0 });
      wrapper.unmount();
    });

    it('fits a track imported while editing, only when the page asks', async () => {
      const { wrapper, map } = await mountMap({ edit: emptyEdit, show3d: true });
      await open3d(wrapper);
      const imported = {
        point: null,
        lines: [
          [
            [7.1, 45.1, NaN, NaN],
            [7.2, 45.2, NaN, NaN],
          ],
        ],
      };
      await wrapper.setProps({ edit: { ...emptyEdit, geometry: imported } });
      await flushPromises();
      map.cameras.length = 0;
      const exposed = wrapper.vm as unknown as { fitMapToDocuments(force?: boolean): Promise<unknown> };

      await exposed.fitMapToDocuments();
      expect(map.cameras).toEqual([]);

      await exposed.fitMapToDocuments(true);
      expect(map.cameras).toHaveLength(1);
      expect(map.cameras[0]).toHaveProperty('bounds');
      wrapper.unmount();
    });

    it('tells the page of the moves of the view while editing', async () => {
      const { wrapper, map } = await mountMap({ edit: emptyEdit, show3d: true });
      await open3d(wrapper);
      const before = wrapper.emitted('move')?.length ?? 0;

      map.fire('moveend');

      expect(wrapper.emitted('move')).toHaveLength(before + 1);
      wrapper.unmount();
    });
  });
});
