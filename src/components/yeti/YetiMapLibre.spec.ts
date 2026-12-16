import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import YetiMapLibre from './YetiMapLibre.vue';
import { YETI_LAYER_PANEL_ID } from './yeti-maplibre';
import { useYetixStore } from './yetix';

import { resetMocks, state } from '@/components/map/maplibre-mock';
import { mountMap as mount } from '@/components/map/test-utils';
import { fromLonLat } from '@/js/geo/projection';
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
  addSvgImage: async (
    map: { hasImage(id: string): boolean; addImage(id: string, image: unknown): void },
    id: string
  ) => {
    if (!map.hasImage(id)) map.addImage(id, {});
  },
}));

// the place YetiView gives to the layer panel
const mountYeti = async (path = '/yeti') => {
  const target = document.createElement('div');
  target.id = YETI_LAYER_PANEL_ID;
  document.body.appendChild(target);
  const mounted = await mount({}, YetiMapLibre, path);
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

describe('YetiMapLibre', () => {
  it('shows the shared map with its 3D view, its place search and its geolocation', async () => {
    const { wrapper } = await mountYeti();
    expect(wrapper.find('.ol-control-3d').exists()).toBe(true);
    expect(wrapper.find('.ol-control-center-on-geolocation').exists()).toBe(true);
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
      (header) => header.textContent?.trim() === 'Base layer'
    )!;
    baseHeader.nextElementSibling!.children[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flushPromises();
    const stored = JSON.parse(window.localStorage.getItem('DocumentMap.preferences') ?? '{}');
    expect(stored['yeti-map-settings']).toEqual({ category: 'ortho' });
    expect(stored.settings).toBeUndefined();
    wrapper.unmount();
  });
});
