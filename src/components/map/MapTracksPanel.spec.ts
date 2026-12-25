import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import MapTracksPanel from './MapTracksPanel.vue';
import { nearTrack } from './near-track';

import { fromLonLat } from '@/js/geo/projection';
import { useGpsFilesStore } from '@/stores/gps-files';

// the GPS files are kept in IndexedDB, which jsdom has not
vi.mock('idb-keyval', () => ({
  del: async () => undefined,
  getMany: async () => [],
  keys: async () => [],
  set: async () => undefined,
}));

const track = (id: number) => ({ type: id % 2 ? 'o' : 'r', document_id: id, title: `Track ${id}`, date_end: null });
const waypoint = (id: number) => ({ type: 'w', document_id: id, waypoint_type: 'summit', locales: [] });

const mountPanel = async (props: Record<string, unknown>) => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      ...['route', 'outing', 'waypoint'].map((name) => ({
        path: `/${name}/:id`,
        name,
        component: { render: () => null },
      })),
      { path: '/outings/add/:lang', name: 'outing-add', component: { render: () => null } },
    ],
  });
  await router.push('/route/1');
  const wrapper = mount(MapTracksPanel, {
    props,
    global: {
      plugins: [router, pinia],
      stubs: { FaIcon: true, ElevationProfile: true, IconWaypointType: true, DocumentTitle: true },
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, unknown>) =>
            text.replace(/%\{(\w+)\}/g, (_, key) => String(params?.[key])),
          $ngettext: (one: string, other: string, n: number) => (n === 1 ? one : other).replace('%{n}', String(n)),
          $language: { current: 'fr' },
          $dateUtils: { toLocalizedString: () => '' },
          $documentUtils: { getDocumentType: (type: string) => ({ o: 'outing', r: 'route', w: 'waypoint' })[type] },
        } as never,
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('MapTracksPanel', () => {
  // jsdom does not scroll
  beforeEach(() => void (Element.prototype.scrollIntoView = vi.fn()));
  afterEach(() => vi.restoreAllMocks());

  it('lists 8 routes and outings, the others behind "N more…"', async () => {
    const wrapper = await mountPanel({ overlayTracks: Array.from({ length: 22 }, (_, i) => track(i + 1)) });
    const rows = () => wrapper.findAll('.panel-list')[0].findAll('li');
    expect(rows()).toHaveLength(8);
    const more = wrapper.find('.panel-more button');
    expect(more.text()).toBe('14 more…');
    await more.trigger('click');
    expect(rows()).toHaveLength(22);
    await wrapper.find('.panel-more button').trigger('click');
    expect(rows()).toHaveLength(8);
  });

  it('has no "N more…" line for a short list', async () => {
    const wrapper = await mountPanel({ overlayTracks: Array.from({ length: 8 }, (_, i) => track(i + 1)) });
    expect(wrapper.find('.panel-more').exists()).toBe(false);
  });

  it('limits the waypoints too', async () => {
    const wrapper = await mountPanel({ waypoints: Array.from({ length: 57 }, (_, i) => waypoint(i + 1)) });
    expect(wrapper.findAll('.panel-list')[1].findAll('li')).toHaveLength(8);
    expect(wrapper.find('.panel-more button').text()).toBe('49 more…');
  });

  it('asks the map for the sheet of a row, and leaves a Ctrl-click to the link', async () => {
    const wrapper = await mountPanel({ overlayTracks: [track(1)] });
    const link = wrapper.find('.panel-list a');
    await link.trigger('click');
    expect(wrapper.emitted('open-document')).toEqual([[track(1)]]);
    await link.trigger('click', { ctrlKey: true });
    expect(wrapper.emitted('open-document')).toHaveLength(1);
  });

  it('shows nothing for a hovered item that is not listed', async () => {
    const tracks = Array.from({ length: 12 }, (_, i) => track(i + 1));
    const wrapper = await mountPanel({ overlayTracks: tracks, highlightedDocument: tracks[10] });
    expect(wrapper.find('.is-highlighted').exists()).toBe(false);
    await wrapper.setProps({ highlightedDocument: tracks[2] });
    expect(wrapper.find('.is-highlighted').exists()).toBe(true);
  });

  it('says what it holds in its header once folded, on the side', async () => {
    const props = {
      overlayTracks: Array.from({ length: 22 }, (_, i) => track(i + 1)),
      waypoints: Array.from({ length: 57 }, (_, i) => waypoint(i + 1)),
    };
    const wrapper = await mountPanel(props);
    expect(wrapper.find('.panel-counts').exists()).toBe(false);
    await wrapper.find('.panel-toggle').trigger('click');
    expect(wrapper.find('.panel-counts').text()).toBe('0 tracks · 22 routes and outings · 57 waypoints');
    expect(wrapper.find('.panel-body').attributes('style')).toContain('display: none');
    // under the map, the header stays as it was
    await wrapper.setProps({ bottom: true });
    expect(wrapper.find('.panel-counts').exists()).toBe(false);
  });

  describe('along the track selected', () => {
    const line = (...positions: number[][]) => ({
      type: 'LineString',
      coordinates: positions.map((position) => fromLonLat(position)),
    });
    const near = nearTrack(line([6, 45], [6, 45.03]));
    const gpsTrack = {
      id: 'mine',
      name: 'Mine',
      color: '#ff0000',
      visible: true,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [6, 45, 0, 0],
          [6, 45.03, 0, 0],
        ],
      },
    };
    const along = (id: number, latitude: number) => ({
      ...track(id),
      geometry: { geom_detail: JSON.stringify(line([6, 45], [6, latitude])) },
    });

    it('offers to keep to it once a track is selected', async () => {
      const wrapper = await mountPanel({});
      expect(wrapper.find('.panel-scope').exists()).toBe(false);
      useGpsFilesStore().add({
        id: 'f',
        name: 'f',
        tracks: [gpsTrack],
        waypoints: [],
        visible: true,
        added: 0,
      } as never);
      await wrapper.setProps({ selected: ['mine'] });
      const buttons = wrapper.findAll('.panel-scope button');
      expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual(['true', 'false']);
      await buttons[1].trigger('click');
      expect(wrapper.emitted('update:along')).toEqual([[true]]);
    });

    it('lists the routes that follow it the most first, and where the waypoints are on it', async () => {
      const wrapper = await mountPanel({
        along: true,
        near,
        reach: 250,
        overlayTracks: [along(1, 45.01), along(2, 45.03)],
        waypoints: [{ ...waypoint(5), geometry: { geom: JSON.stringify({ coordinates: fromLonLat([6, 45.02]) }) } }],
      });
      const [routes, waypoints] = wrapper.findAll('.panel-list');
      expect(routes.findAll('a').map((link) => link.text())).toEqual(['Track 2', 'Track 1']);
      expect(routes.findAll('.panel-along').map((text) => text.text())).toEqual([
        '3,4 km in common',
        '1,1 km in common',
      ]);
      expect(waypoints.find('.panel-along').text()).toBe('km 2,2');

      await wrapper.find('.panel-reach select').setValue('500');
      expect(wrapper.emitted('update:reach')).toEqual([[500]]);
    });

    it('says when waypoints are missing, even if few of them are listed', async () => {
      const missing = 'Choose a shorter distance to see all the waypoints';
      const wrapper = await mountPanel({ along: true, near, reach: 250, waypoints: [waypoint(5)] });
      expect(wrapper.text()).not.toContain(missing);
      await wrapper.setProps({ waypointsMissing: true });
      expect(wrapper.text()).toContain(missing);
      await wrapper.setProps({ waypoints: [] });
      expect(wrapper.text()).toContain(missing);
      expect(wrapper.text()).not.toContain('No waypoint this close to the track');
    });
  });

  describe('on the side of the map', () => {
    const lists = () => ({
      overlayTracks: Array.from({ length: 22 }, (_, i) => track(i + 1)),
      waypoints: Array.from({ length: 57 }, (_, i) => waypoint(i + 1)),
    });
    const sections = (wrapper: Awaited<ReturnType<typeof mountPanel>>) => wrapper.findAll('.panel-section');
    const folded = (wrapper: Awaited<ReturnType<typeof mountPanel>>) =>
      sections(wrapper).map((section) => section.classes('is-folded'));

    it('folds a section to its title row, and unfolds it', async () => {
      const wrapper = await mountPanel(lists());
      expect(folded(wrapper)).toEqual([false, false, false]);
      await sections(wrapper)[1].find('.panel-section-fold').trigger('click');
      expect(folded(wrapper)).toEqual([false, true, false]);
      // the count stays
      expect(sections(wrapper)[1].find('.panel-section-title').text()).toContain('(22)');
      await sections(wrapper)[1].find('.panel-section-fold').trigger('click');
      expect(folded(wrapper)).toEqual([false, false, false]);
    });

    it('maximizes a list with its "N more…" line, and folds the others', async () => {
      const wrapper = await mountPanel(lists());
      await sections(wrapper)[1].find('.panel-more button').trigger('click');
      expect(folded(wrapper)).toEqual([true, false, true]);
      expect(sections(wrapper)[1].classes('is-maximized')).toBe(true);
      expect(sections(wrapper)[1].findAll('li')).toHaveLength(22);
      // the other list takes the panel in its turn
      await sections(wrapper)[1].find('.panel-more button').trigger('click');
      expect(folded(wrapper)).toEqual([false, false, false]);
      await sections(wrapper)[2].find('.panel-more button').trigger('click');
      expect(folded(wrapper)).toEqual([true, true, false]);
      // the title of a folded section brings the panel back to normal
      await sections(wrapper)[0].find('.panel-section-fold').trigger('click');
      expect(folded(wrapper)).toEqual([false, false, false]);
      expect(sections(wrapper)[2].findAll('li')).toHaveLength(8);
    });

    it('does not fold anything under the map', async () => {
      const wrapper = await mountPanel({ ...lists(), bottom: true });
      expect(wrapper.find('.panel-section-fold').exists()).toBe(false);
      await sections(wrapper)[1].find('.panel-more button').trigger('click');
      expect(folded(wrapper)).toEqual([false, false, false]);
      expect(sections(wrapper)[1].findAll('li')).toHaveLength(22);
    });
  });

  it('adds the file of a document once: the next time it shows the one already there', async () => {
    const wrapper = await mountPanel({});
    const file = () => ({
      id: Math.random().toString(),
      name: 'Boucle',
      source: 'r1',
      tracks: [
        {
          id: Math.random().toString(),
          name: 'Boucle',
          geometry: {
            type: 'LineString',
            coordinates: [
              [5, 45, 0, 0],
              [5.1, 45.1, 0, 0],
            ],
          },
          color: '#f00',
          visible: true,
        },
      ],
      waypoints: [],
      visible: true,
      added: Date.now(),
    });
    const vm = wrapper.vm as unknown as { addGpsFile(file: object): Promise<void> };
    await vm.addGpsFile(file());
    await vm.addGpsFile(file());
    const store = useGpsFilesStore();
    expect(store.files).toHaveLength(1);
    expect(wrapper.emitted('update:selected')).toHaveLength(2);
    expect(wrapper.emitted('update:selected')![1]).toEqual([[store.files[0].tracks[0].id]]);
    expect(wrapper.emitted('fit')).toHaveLength(2);
  });

  it('shows again the file of a document that was hidden', async () => {
    const wrapper = await mountPanel({});
    const vm = wrapper.vm as unknown as { addGpsFile(file: object): Promise<void> };
    const line = {
      type: 'LineString',
      coordinates: [
        [5, 45, 0, 0],
        [5.1, 45.1, 0, 0],
      ],
    };
    const make = () => ({
      id: Math.random().toString(),
      name: 'B',
      source: 'r1',
      waypoints: [],
      visible: true,
      added: 1,
      tracks: [{ id: Math.random().toString(), name: 'B', geometry: line, color: '#f00', visible: true }],
    });
    await vm.addGpsFile(make());
    const store = useGpsFilesStore();
    store.files[0].visible = false;
    store.files[0].tracks[0].visible = false;
    await vm.addGpsFile(make());
    expect(store.files).toHaveLength(1);
    expect(store.files[0].visible).toBe(true);
    expect(store.files[0].tracks[0].visible).toBe(true);
  });

  it('unfolds the tracks and brings a list back to normal when a file is added', async () => {
    const wrapper = await mountPanel({ overlayTracks: Array.from({ length: 22 }, (_, i) => track(i + 1)) });
    await wrapper.findAll('.panel-section')[1].find('.panel-more button').trigger('click');
    expect(wrapper.findAll('.panel-section')[0].classes('is-folded')).toBe(true);
    const added = {
      id: 'f',
      name: 'f',
      tracks: [
        {
          id: 't',
          name: 't',
          geometry: {
            type: 'LineString',
            coordinates: [
              [5, 45, 0, 0],
              [5.1, 45.1, 0, 0],
            ],
          },
          color: '#f00',
          visible: true,
        },
      ],
      waypoints: [],
      visible: true,
      added: 1,
    };
    await (wrapper.vm as unknown as { addGpsFile(file: object): Promise<void> }).addGpsFile(added);
    await flushPromises();
    expect(wrapper.findAll('.panel-section').some((section) => section.classes('is-folded'))).toBe(false);
  });
});
