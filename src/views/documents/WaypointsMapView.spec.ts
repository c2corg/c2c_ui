import { flushPromises, shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import WaypointsMapView from './WaypointsMapView.vue';

import { EUROPE_BBOX, WIDE_BBOX } from '@/components/map/default-extents';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';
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

// the ski routes selected, given to the button of the page as the sheet of the map gives them
let selectedRoutes: unknown[] = [];
const added: unknown[] = [];
const MapTracksPanelStub = {
  name: 'MapTracksPanel',
  props: {
    showWaypoints: Boolean,
    waypoints: Array,
    waypointsMissing: Boolean,
    near: Object,
    along: Boolean,
    reach: Number,
  },
  methods: {
    async addGpsFile(file: { source: string }) {
      added.push(file.source);
      useGpsFilesStore().files.push(file as never);
    },
  },
  render: () => null,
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
        C2cMap: {
          name: 'C2cMap',
          inheritAttrs: false,
          props: {
            documents: Array,
            forceFilter: Boolean,
            monochromeMarkers: Boolean,
            edit: Object,
            overlayScope: String,
            tracksFilters: Object,
            nearTrack: Object,
            routesFilters: Object,
            densityFilterCount: Number,
            densitySettingsTitle: String,
            protectionAreasByDefault: Boolean,
            snowOverlays: Boolean,
            skiRoutesSelectable: Boolean,
          },
          render(this: { $slots: Record<string, (props: object) => unknown> }) {
            return selectedRoutes.length ? this.$slots['route-actions']?.({ routes: selectedRoutes }) : null;
          },
        },
        MapTracksPanel: MapTracksPanelStub,
      },
    },
  });
  await flushPromises();
  const map = () => wrapper.findComponent({ name: 'C2cMap' });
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

  describe('the activities of the Outings and Routes overlays (?oact=)', () => {
    it('filters both overlays by them, and none without them', async () => {
      mockRequests();
      const none = await mountView('/map?bbox=1,2,3,4&overlays=outing,route');
      expect(none.map().props()).toMatchObject({ tracksFilters: null, routesFilters: null, densityFilterCount: 0 });

      // in the order of the filters of the lists; an unknown activity is ignored
      const { map, router } = await mountView('/map?bbox=1,2,3,4&oact=hiking,nonsense,skitouring');
      expect(map().props()).toMatchObject({
        tracksFilters: { act: 'skitouring,hiking' },
        routesFilters: { act: 'skitouring,hiking' },
        densityFilterCount: 2,
        densitySettingsTitle: 'Activities',
      });

      await router.replace({ query: { bbox: '1,2,3,4', oact: 'snowshoeing' } });
      await flushPromises();
      expect(map().props()).toMatchObject({
        tracksFilters: { act: 'snowshoeing' },
        routesFilters: { act: 'snowshoeing' },
      });
    });

    it('does not search the waypoints with them: `oact` is not `act`', async () => {
      const { getAll } = mockRequests();
      const { zoomTo, map, router } = await mountView('/map?bbox=1,2,3,4&oact=hiking&wtyp=summit');
      await zoomTo(12);
      expect(getAll).toHaveBeenCalledTimes(1);
      expect(getAll).toHaveBeenCalledWith({ bbox: '1,2,3,4', wtyp: 'summit', limit: 500, pl: 'fr' });

      // another selection: the same waypoints, no new search; the filters of the overlays are the only ones to change
      await router.replace({ query: { ...router.currentRoute.value.query, oact: 'skitouring,hiking' } });
      await flushPromises();
      expect(getAll).toHaveBeenCalledTimes(1);
      expect(map().props('tracksFilters')).toEqual({ act: 'skitouring,hiking' });

      // `act` is the search of the waypoints, and not the filter of the overlays
      await router.replace({ query: { ...router.currentRoute.value.query, act: 'hiking' } });
      await flushPromises();
      expect(getAll).toHaveBeenLastCalledWith({
        bbox: '1,2,3,4',
        wtyp: 'summit',
        act: 'hiking',
        limit: 500,
        pl: 'fr',
      });
    });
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

  it('offers the layers of winter and adds the ski routes selected to the tracks, once', async () => {
    mockRequests();
    const skiRoute = (id: number) => ({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [6.8, 45.9],
          [6.81, 45.91],
        ],
      },
      properties: { id, name: `Route ${id}` },
    });
    selectedRoutes = [skiRoute(1), skiRoute(2)];
    const { wrapper, map } = await mountView('/map');
    expect(map().props()).toMatchObject({ snowOverlays: true, skiRoutesSelectable: true });
    const button = () => wrapper.find('.sheet-track-button');
    expect(button().attributes()).toMatchObject({ title: 'Add to my tracks', 'aria-label': 'Add to my tracks' });

    await button().trigger('click');
    await flushPromises();
    expect(added).toEqual(['winter-route-1', 'winter-route-2']);
    const files = useGpsFilesStore().files;
    expect(files.map((file) => file.tracks[0].name)).toEqual(['Route 1', 'Route 2']);
    expect(button().attributes('title')).toBe('In my tracks');
    expect(button().classes()).toContain('is-added');

    // again: the panel is given the files it has, which it adds once
    await button().trigger('click');
    await flushPromises();
    expect(added).toEqual(['winter-route-1', 'winter-route-2', 'winter-route-1', 'winter-route-2']);
    selectedRoutes = [];
  });

  describe('along the track selected', () => {
    const at = (id: number, lon: number, lat: number) => ({
      ...waypoint(id),
      geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) }) },
    });
    const track = (id: string, lon: number) => ({
      id,
      name: id,
      color: '#ff0000',
      visible: true,
      geometry: {
        type: 'LineString',
        coordinates: [
          [lon, 45, 0, 0],
          [lon, 45.03, 0, 0],
        ],
      },
    });
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 450));
      await flushPromises();
    };

    it('shows the waypoints near it, in its order, wherever the view is, then those of the view again', async () => {
      const { getAll } = mockRequests();
      const { wrapper, map, zoomTo, hint } = await mountView('/map?bbox=1,2,3,4&wtyp=summit');
      // zoomed out: no waypoint of the view
      await zoomTo(8);
      getAll.mockReset();
      getAll.mockResolvedValue({
        data: { documents: [at(1, 6.001, 45.02), at(2, 6.1, 45.01), at(3, 6, 45.01), at(4, 6.005, 45.01)], total: 4 },
      } as never);
      useGpsFilesStore().files.push({
        id: 'f',
        name: 'f',
        visible: true,
        tracks: [track('a', 6)],
        waypoints: [],
      } as never);
      const panel = () => wrapper.findComponent({ name: 'MapTracksPanel' });
      panel().vm.$emit('update:selected', ['a']);
      await flushPromises();
      expect(panel().props('near')).toBeNull();

      panel().vm.$emit('update:along', true);
      await settle();
      expect(getAll).toHaveBeenCalledTimes(1);
      const params = getAll.mock.calls[0][0] as Record<string, unknown>;
      expect(params).toMatchObject({ wtyp: 'summit', limit: 500 });
      expect(params.bbox).not.toBe('1,2,3,4');
      expect((map().props('documents') as { document_id: number }[]).map((w) => w.document_id)).toEqual([3, 1]);
      expect(panel().props('waypoints')).toHaveLength(2);
      expect(map().props('nearTrack')).toBe(panel().props('near'));
      expect(hint()).toBeNull();

      // further from it
      panel().vm.$emit('update:reach', 500);
      await settle();
      expect((map().props('documents') as { document_id: number }[]).map((w) => w.document_id)).toEqual([3, 4, 1]);

      panel().vm.$emit('update:along', false);
      await settle();
      expect(map().props('documents')).toEqual([]);
      expect(map().props('nearTrack')).toBeNull();
      expect(hint()).toBe('Zoom in to show more data');
    });

    // the view along a track, its first request sent
    const mountAlong = async () => {
      const requests = mockRequests();
      const view = await mountView('/map?bbox=1,2,3,4');
      useGpsFilesStore().files.push({
        id: 'f',
        name: 'f',
        visible: true,
        tracks: [track('a', 6)],
        waypoints: [],
      } as never);
      const panel = () => view.wrapper.findComponent({ name: 'MapTracksPanel' });
      panel().vm.$emit('update:selected', ['a']);
      panel().vm.$emit('update:along', true);
      await settle();
      expect(requests.getAll).toHaveBeenCalledTimes(1);
      return { ...requests, ...view, panel };
    };

    it('ignores the answer for the previous distance as soon as another one is chosen', async () => {
      const { answers, panel } = await mountAlong();
      panel().vm.$emit('update:reach', 500);
      await flushPromises();
      answers[0]([at(1, 6, 45.01)] as never, 1);
      await flushPromises();
      expect(panel().props('waypoints')).toEqual([]);

      await settle();
      answers[1]([at(2, 6, 45.01)] as never, 1);
      await flushPromises();
      expect(panel().props('waypoints')).toHaveLength(1);
      expect(panel().props('waypointsMissing')).toBe(false);
    });

    it('says when the API did not give all the waypoints', async () => {
      const { answers, getAll, panel } = await mountAlong();
      getAll.mockResolvedValue({ data: { documents: [at(1, 6, 45.01)], total: 900 } } as never);
      answers[0]([at(1, 6, 45.01)] as never, 900);
      await flushPromises();
      expect(panel().props('waypoints')).toHaveLength(1);
      expect(panel().props('waypointsMissing')).toBe(true);
    });

    it('asks nothing more once the page is left', async () => {
      const { getAll, wrapper, panel } = await mountAlong();
      panel().vm.$emit('update:reach', 500);
      await flushPromises();
      wrapper.unmount();
      await settle();
      expect(getAll).toHaveBeenCalledTimes(1);
    });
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
