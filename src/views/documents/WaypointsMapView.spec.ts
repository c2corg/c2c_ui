import { flushPromises, shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import WaypointsMapView from './WaypointsMapView.vue';

import { EUROPE_BBOX, WIDE_BBOX } from '@/components/map/default-extents';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGpsFilesStore } from '@/stores/gps-files';
import { useOfflineStore } from '@/stores/offline';

// the GPS files are kept in IndexedDB, which jsdom has not: they last as long as the page
vi.mock('idb-keyval', () => ({
  del: async () => undefined,
  getMany: async () => [],
  keys: async () => [],
  set: async () => undefined,
}));

// the requests of the waypoints, answered when the test says
type Answer = (documents: object[], total: number) => void;
const mockRequests = () => {
  const answers: Answer[] = [];
  const getAll = vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockImplementation(() => {
    const request = {
      then(callback: (response: { data: { documents: object[]; total: number } }) => void) {
        answers.push((documents, total) => callback({ data: { documents, total } }));
        return request;
      },
    };
    return request as never;
  });
  return { getAll, answers };
};

const mountView = async (url: string, isMobile = false) => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/map', name: 'waypoints-map', component: { render: () => null } },
      { path: '/routes', name: 'routes', component: { render: () => null } },
    ],
  });
  await router.push(url);
  const wrapper = shallowMount(WaypointsMapView, {
    global: {
      plugins: [router, pinia],
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $language: { current: 'fr' },
          $screen: { isMobile },
        } as never,
      },
      stubs: {
        MapView: {
          name: 'MapView',
          props: {
            documents: Array,
            forceFilter: Boolean,
            monochromeMarkers: Boolean,
            edit: Object,
            overlayScope: String,
            protectionAreasByDefault: Boolean,
          },
          render: () => null,
        },
      },
    },
  });
  await flushPromises();
  const map = () => wrapper.findComponent({ name: 'MapView' });
  const zoomTo = async (zoom: number) => {
    map().vm.$emit('zoom', zoom);
    await flushPromises();
  };
  const hint = () => (wrapper.find('.map-hint').exists() ? wrapper.find('.map-hint').text() : null);
  return { wrapper, router, map, zoomTo, hint };
};

const waypoint = (id: number) => ({ document_id: id, type: 'w' });

describe('WaypointsMapView', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens on a large area without an extent in its link: Europe on a phone', async () => {
    mockRequests();
    expect((await mountView('/map?overlays=outing')).router.currentRoute.value.query).toEqual({
      overlays: 'outing',
      bbox: WIDE_BBOX,
    });
    expect((await mountView('/map', true)).router.currentRoute.value.query).toEqual({ bbox: EUROPE_BBOX });
  });

  it('shows the sensitive areas by default, and says to zoom in for them too', async () => {
    mockRequests();
    const { map, zoomTo, hint } = await mountView('/map?bbox=1,2,3,4');
    expect(map().props('protectionAreasByDefault')).toBe(true);
    map().vm.$emit('protection-areas', true);

    await zoomTo(10);
    expect(hint()).toBe('Zoom in to show more data');
    await zoomTo(11);
    expect(hint()).toBeNull();

    // offline, the map does not show them: no hint for them
    useOfflineStore().online = false;
    await zoomTo(10);
    expect(hint()).toBeNull();
    useOfflineStore().online = true;
    await zoomTo(10);
    expect(hint()).toBe('Zoom in to show more data');

    // hidden: the waypoints alone
    map().vm.$emit('protection-areas', false);
    await zoomTo(10);
    expect(hint()).toBeNull();
  });

  it('shows the waypoints of the view from zoom 11 (OpenLayers, 10 of MapLibre), up to 500, with the filters of the link', async () => {
    const { getAll, answers } = mockRequests();
    const { map, zoomTo, hint } = await mountView('/map?bbox=1,2,3,4&wtyp=summit&overlays=outing');
    expect(map().props()).toMatchObject({ forceFilter: true, monochromeMarkers: false });

    await zoomTo(9.4);
    expect(getAll).not.toHaveBeenCalled();
    expect(hint()).toBe('Zoom in to show more data');

    await zoomTo(9.5);
    expect(getAll).toHaveBeenCalledWith({ bbox: '1,2,3,4', wtyp: 'summit', limit: 500, pl: 'fr' });
    answers[0]([waypoint(1), waypoint(2)], 2);
    await flushPromises();
    expect(map().props('documents')).toEqual([waypoint(1), waypoint(2)]);
    expect(hint()).toBeNull();

    // zoomed in further: the same search
    await zoomTo(13);
    expect(getAll).toHaveBeenCalledTimes(1);

    await zoomTo(8);
    expect(map().props('documents')).toEqual([]);
  });

  it('keeps the waypoints shown until those of the last move come, and says when some are missing', async () => {
    const { answers } = mockRequests();
    const { router, map, zoomTo, hint } = await mountView('/map?bbox=1,2,3,4&monochrome=true');
    // the markers all in the colour of the site, as asked
    expect(map().props('monochromeMarkers')).toBe(true);
    await zoomTo(12);
    answers[0]([waypoint(1)], 1);
    await router.replace({ query: { bbox: '5,6,7,8' } });
    await router.replace({ query: { bbox: '9,10,11,12' } });
    await flushPromises();
    expect(map().props('documents')).toEqual([waypoint(1)]);

    answers[2]([waypoint(3), waypoint(4)], 900);
    // a late answer to a previous move
    answers[1]([waypoint(5)], 1);
    await flushPromises();
    expect(map().props('documents')).toEqual([waypoint(3), waypoint(4)]);
    expect(hint()).toBe('Zoom in to see all the waypoints (2 / 900)');
  });

  it('hides the waypoints when the "Waypoints" button of the map turns them off', async () => {
    const { getAll, answers } = mockRequests();
    const { wrapper, map, zoomTo, hint } = await mountView('/map?bbox=1,2,3,4');
    expect(map().props('overlayScope')).toBe('map');
    await zoomTo(12);
    answers[0]([waypoint(1)], 900);
    await flushPromises();

    map().vm.$emit('waypoints-overlay', false);
    await flushPromises();
    expect(map().props('documents')).toEqual([]);
    expect(hint()).toBeNull();
    expect(wrapper.findComponent({ name: 'MapTracksPanel' }).props('showWaypoints')).toBe(false);

    map().vm.$emit('waypoints-overlay', true);
    await flushPromises();
    expect(getAll).toHaveBeenCalledTimes(2);
  });

  describe('a track drawn on the map', () => {
    const edited = (lines: number[][][]) => ({ point: null, lines });
    const track = () => useGpsFilesStore().files[0].tracks[0];

    it('keeps the times it knows when some positions have none', async () => {
      mockRequests();
      const { wrapper, map } = await mountView('/map');
      wrapper.findComponent({ name: 'MapTracksPanel' }).vm.$emit('draw-track');
      await flushPromises();

      map().vm.$emit(
        'edit',
        edited([
          [
            [6, 45, 1000, 100],
            [6.1, 45, 1100, NaN],
            [6.2, 45, NaN, 300],
          ],
        ])
      );
      await flushPromises();

      expect(track().geometry.coordinates).toEqual([
        [6, 45, 1000, 100],
        [6.1, 45, 1100, 0],
        [6.2, 45, 1100, 300],
      ]);
    });

    it('ends when its track is hidden, and takes the colour of the track while edited', async () => {
      mockRequests();
      const { wrapper, map } = await mountView('/map');
      wrapper.findComponent({ name: 'MapTracksPanel' }).vm.$emit('draw-track');
      await flushPromises();
      map().vm.$emit(
        'edit',
        edited([
          [
            [6, 45, NaN, NaN],
            [6.1, 45, NaN, NaN],
          ],
        ])
      );
      await flushPromises();
      const store = useGpsFilesStore();

      store.files[0].tracks[0].color = '#123456';
      await flushPromises();
      expect((map().props('edit') as { color: string }).color).toBe('#123456');

      store.files[0].tracks[0].visible = false;
      await flushPromises();
      expect(map().props('edit')).toBeNull();
    });
  });
});
