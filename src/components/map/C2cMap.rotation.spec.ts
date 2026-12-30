// The turn of the map: in 3D, and in 2D while CampTopo is drawn
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import C2cMap from './C2cMap.vue';
import { resetMocks, state } from './maplibre-mock';
import { WHEEL_GESTURE_GAP } from './scroll-passthrough';
import { mountMap as mount } from './test-utils';

import config from '@/js/config';
import { extentFromLonLat, fromLonLat } from '@/js/geo/projection';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));

const style = {
  version: 8,
  glyphs: 'https://fonts.example/{fontstack}/{range}.pbf',
  sources: { planet: { type: 'vector', tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'] } },
  layers: [{ id: 'water', type: 'fill', source: 'planet', 'source-layer': 'water' }],
};
// a response read at once: the body of a real one takes a few turns of the event loop
const json = (body: unknown) => ({ ok: true, json: async () => body }) as Response;

const route = {
  document_id: 1,
  type: 'r',
  geometry: {
    geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6.8, 45.9]) }),
    geom_detail: JSON.stringify({ type: 'LineString', coordinates: [fromLonLat([6.7, 45.8]), fromLonLat([6.9, 46])] }),
  },
};

const CAMPTOPO = '/?layer=camptopo';
let styles = 0;
const mountMap = async (props: Record<string, unknown> = {}, path = '/') => {
  const mounted = await mount({ syncUrl: true, ...props }, C2cMap, path);
  await flushPromises();
  const map = state.maps.at(-1)!;
  Object.defineProperty(map.container, 'clientWidth', { value: 800, configurable: true });
  Object.defineProperty(map.container, 'clientHeight', { value: 600, configurable: true });
  return { ...mounted, map };
};
type Mounted = Awaited<ReturnType<typeof mountMap>>;

const vm = (wrapper: Mounted['wrapper']) =>
  wrapper.vm as unknown as {
    fitLonLat(extent: number[]): void;
    recenterOnDocuments(): void;
    showProtectionAreas(ids: number[]): void;
  };
const choose = async (wrapper: Mounted['wrapper'], title: string) => {
  await wrapper
    .findAll('.ol-control-layer-switcher .layer-button')
    .find((button) => button.text() === title)!
    .trigger('click');
  await flushPromises();
};
// as a gesture of MapLibre: the camera moved, then its events
const turn = (map: Mounted['map'], bearing: number) => {
  map.jumpTo({ bearing });
  map.fire('movestart', { originalEvent: new MouseEvent('mousedown') });
  map.fire('moveend');
};
const toggle3d = async (wrapper: Mounted['wrapper']) => {
  await wrapper.find('.ol-control-3d button').trigger('click');
  await flushPromises();
};
const compass = (wrapper: Mounted['wrapper']) => wrapper.find('.c2c-map-compass');
const turnable = (map: Mounted['map']) => [map.dragRotate.enabled, map.touchZoomRotate.rotation, map.keyboard.rotation];
const slide = async (map: Mounted['map'], deltaX: number) => {
  map.canvasContainer.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX }));
  await flushPromises();
};

beforeEach(() => {
  resetMocks();
  window.localStorage.clear();
  // a style fetched is kept (map-3d-vector.ts): each spec has its own
  config.urls.campTopoStyle = `https://style.example/${++styles}.json`;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(style));
});

afterEach(() => vi.restoreAllMocks());

// the view of 800 x 600 px at zoom 10, around 6.8, 45.9, north up
const northUp = (map: Mounted['map']) => {
  const [x, y] = fromLonLat([6.8, 45.9]);
  const resolution = (2 * Math.PI * 6378137) / 512 / 2 ** map.zoom;
  return [x - 400 * resolution, y - 300 * resolution, x + 400 * resolution, y + 300 * resolution].map(Math.round);
};

describe('C2cMap turned in 2D', () => {
  it('turns over CampTopo only, without a tilt', async () => {
    const { wrapper, map } = await mountMap();
    expect(turnable(map)).toEqual([false, false, false]);
    expect(map.maxPitch).toBe(0);

    await choose(wrapper, 'CampTopo');

    expect(turnable(map)).toEqual([true, true, true]);
    expect(map.maxPitch).toBe(0);
    expect(map.touchPitch.enabled).toBe(false);
    wrapper.unmount();
  });

  it('does not turn while the raster map stands for CampTopo, nor when its style does not come', async () => {
    let fail = () => {};
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((_, reject) => (fail = () => reject(new Error('offline'))))
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { wrapper, map } = await mountMap({}, CAMPTOPO);
    expect(turnable(map)).toEqual([false, false, false]);

    fail();
    await flushPromises();
    expect(turnable(map)).toEqual([false, false, false]);
    wrapper.unmount();
  });

  it('goes back north up when another base layer takes the place of CampTopo', async () => {
    const { wrapper, map } = await mountMap({}, CAMPTOPO);
    turn(map, 40);

    await choose(wrapper, 'OpenTopoMap');

    expect(map.bearing).toBe(0);
    expect(turnable(map)).toEqual([false, false, false]);
    expect(compass(wrapper).exists()).toBe(false);
    wrapper.unmount();
  });

  it('shows the compass once turned, which puts north up again, flat', async () => {
    const { wrapper, map } = await mountMap({}, CAMPTOPO);
    expect(compass(wrapper).exists()).toBe(false);

    turn(map, 40);
    await flushPromises();
    expect(compass(wrapper).find('svg').attributes('style')).toContain('rotate(-40deg)');

    await compass(wrapper).find('button').trigger('click');
    expect(map.cameras.at(-1)).toEqual({ bearing: 0, pitch: 0 });
    expect(compass(wrapper).exists()).toBe(false);
    wrapper.unmount();
  });

  it('turns with a slide sideways on the trackpad, over CampTopo only', async () => {
    const { wrapper, map } = await mountMap();
    await slide(map, -100);
    expect(map.bearing).toBe(0);

    await choose(wrapper, 'CampTopo');
    await slide(map, -100);

    expect(map.bearing).toBeGreaterThan(0);
    wrapper.unmount();
  });

  it('ignores the moveend of a turn during a zoom', async () => {
    const { wrapper, map } = await mountMap({}, CAMPTOPO);
    const zooms = wrapper.emitted('zoom')?.length ?? 0;

    map.fire('moveend', { duringZoom: true });
    expect(wrapper.emitted('zoom')?.length ?? 0).toBe(zooms);
    map.fire('moveend');
    expect(wrapper.emitted('zoom')).toHaveLength(zooms + 1);
    wrapper.unmount();
  });

  it('keeps the turn when it fits an extent', async () => {
    const { wrapper, map } = await mountMap({ documents: [route] }, CAMPTOPO);
    turn(map, 40);

    vm(wrapper).fitLonLat([6, 45, 7, 46]);
    expect(map.cameras.at(-1)).toMatchObject({ bearing: 40 });
    vm(wrapper).recenterOnDocuments();
    expect(map.cameras.at(-1)).toMatchObject({ bearing: 40 });
    wrapper.unmount();
  });

  it('writes in the URL the extent that opens at the same zoom, north up', async () => {
    const { wrapper, map, router } = await mountMap({ syncView: true }, '/yeti?layer=camptopo');
    turn(map, 45);
    await flushPromises();

    expect(router.currentRoute.value.query.bbox).toBe(northUp(map).join(','));
    wrapper.unmount();
  });

  it('tells the page the view, not the box within it', async () => {
    const { wrapper, map } = await mountMap({}, CAMPTOPO);

    turn(map, 45);

    expect(wrapper.emitted('move')!.at(-1)![0]).toEqual(northUp(map));
    wrapper.unmount();
  });

  // /map: what it draws is what it filters, without a list beside it
  it('writes its whole bounds, without an outline, when it filters without a list', async () => {
    const { wrapper, map, router } = await mountMap({ forceFilter: true }, CAMPTOPO);

    turn(map, 45);
    await flushPromises();

    expect(router.currentRoute.value.query.bbox).toBe(extentFromLonLat(state.extent).map(Math.round).join(','));
    expect(map.data['filter-outline']).toEqual({ type: 'FeatureCollection', features: [] });
    wrapper.unmount();
  });

  describe('the filter on the extent', () => {
    // the ground under a screen of 800 x 600 px turned by the bearing of the map, a pixel a thousandth of a degree
    const turnGround = (map: Mounted['map']) => {
      map.unproject = ([x, y]) => {
        const angle = (map.bearing * Math.PI) / 180;
        const [east, north] = [x - 400, 300 - y];
        return {
          lng: 6.8 + (east * Math.cos(angle) + north * Math.sin(angle)) / 1000,
          lat: 45.9 + (north * Math.cos(angle) - east * Math.sin(angle)) / 1000,
        };
      };
    };
    const filtered = async (bearing: number) => {
      const mounted = await mountMap({ showFilterControl: true }, CAMPTOPO);
      turnGround(mounted.map);
      await mounted.wrapper.find('#filter-documents-with-map').setValue(true);
      turn(mounted.map, bearing);
      await flushPromises();
      const bbox = String(mounted.router.currentRoute.value.query.bbox).split(',').map(Number);
      return { ...mounted, bbox };
    };
    const expectExtent = (bbox: number[], lonLat: number[]) =>
      extentFromLonLat(lonLat).forEach((value, i) => expect(Math.abs(bbox[i]! - value)).toBeLessThan(2));

    it('takes the ground seen on a map turned a quarter', async () => {
      const { wrapper, map, bbox } = await filtered(90);
      // 600 px from west to east, 800 px from south to north
      expectExtent(bbox, [6.5, 45.5, 7.1, 46.3]);
      expect(map.data['filter-outline']).toMatchObject({ type: 'Polygon' });
      wrapper.unmount();
    });

    it('takes a box within the view of a turned map, smaller than its bounds', async () => {
      const { wrapper, bbox } = await filtered(45);
      const half = 0.4 / Math.SQRT2;
      expectExtent(bbox, [6.8 - half, 45.9 - half, 6.8 + half, 45.9 + half]);
      wrapper.unmount();
    });

    // where a new outing is edited, the page searches the routes there
    it('tells the box within a turned map being edited, not its view north up', async () => {
      const edit = { geometry: { point: null, lines: [] }, pointEditable: false, linesEditable: true, key: 'new' };
      const { wrapper, map } = await mountMap({ edit }, CAMPTOPO);
      turnGround(map);

      turn(map, 90);

      expectExtent(wrapper.emitted('move')!.at(-1)![0] as number[], [6.5, 45.5, 7.1, 46.3]);
      wrapper.unmount();
    });

    it('takes the bounds of the map north up, without an outline', async () => {
      const { wrapper, map, bbox } = await filtered(0);
      expectExtent(bbox, state.extent);
      expect(map.data['filter-outline']).toEqual({ type: 'FeatureCollection', features: [] });
      wrapper.unmount();
    });
  });
});

describe('C2cMap turned, from 2D to 3D and back', () => {
  const props = { documents: [route], show3d: true };

  it('keeps the bearing to 3D, and gives a document its 2D view back, turned as left', async () => {
    const { wrapper, map } = await mountMap(props, CAMPTOPO);
    turn(map, 40);

    await toggle3d(wrapper);
    expect(map.bearing).toBe(40);
    expect(map.pitch).toBe(60);
    expect(map.maxPitch).toBe(85);
    expect(map.touchPitch.enabled).toBe(true);
    turn(map, 120);

    await toggle3d(wrapper);
    expect(map.bearing).toBe(40);
    expect(map.pitch).toBe(0);
    expect(map.maxPitch).toBe(0);
    expect(turnable(map)).toEqual([true, true, true]);
    wrapper.unmount();
  });

  it('keeps the bearing of a list over CampTopo', async () => {
    const list = [route, { ...route, document_id: 2 }];
    const { wrapper, map } = await mountMap({ ...props, documents: list }, CAMPTOPO);
    turn(map, 40);
    const fit = vi.spyOn(map, 'cameraForBounds');

    await toggle3d(wrapper);
    // the zoom of the view found north up: found turned, its bounds would zoom out
    expect(fit).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ bearing: 0 }));
    expect(map.bearing).toBe(40);
    turn(map, 120);

    await toggle3d(wrapper);

    expect(map.bearing).toBe(120);
    expect(map.pitch).toBe(0);
    wrapper.unmount();
  });

  // the snap to north of a slide ending near north in 3D must not undo the bearing given back to the 2D map
  it('gives the 2D view its bearing back right after a slide ending near north', async () => {
    const { wrapper, map } = await mountMap(props, CAMPTOPO);
    turn(map, 40);
    await toggle3d(wrapper);
    turn(map, 0);
    await slide(map, -10);
    expect(map.bearing).toBeGreaterThan(0);

    await toggle3d(wrapper);
    await new Promise((resolve) => setTimeout(resolve, WHEEL_GESTURE_GAP + 50));

    expect(map.bearing).toBe(40);
    wrapper.unmount();
  });

  it('comes back north up on a raster map', async () => {
    const { wrapper, map } = await mountMap(props);
    await toggle3d(wrapper);
    expect(turnable(map)).toEqual([true, true, true]);
    turn(map, 120);
    await flushPromises();
    expect(compass(wrapper).exists()).toBe(true);

    await toggle3d(wrapper);

    expect(map.bearing).toBe(0);
    expect(turnable(map)).toEqual([false, false, false]);
    expect(compass(wrapper).exists()).toBe(false);
    wrapper.unmount();
  });
});
