import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import MapDocumentSheet from './MapDocumentSheet.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import transportService from '@/js/apis/transport-service';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/routes/:id', name: 'route', component: { render: () => null } },
    { path: '/waypoints/:id', name: 'waypoint', component: { render: () => null } },
    { path: '/outings/:id', name: 'outing', component: { render: () => null } },
    { path: '/:path(.*)*', component: { render: () => null } },
  ],
});

const names: Record<string, string> = { r: 'route', w: 'waypoint', o: 'outing' };
const globalProperties = {
  $gettext: (text: string) => text,
  $language: { current: 'fr' },
  $filters: { uppercaseFirstLetter: (text: string) => text, stripMarkdown: (text: string) => text },
  $dateUtils: { toLocalizedString: (date: string) => `on ${date}` },
  $documentUtils: {
    getDocumentType: (type: string) => names[type],
    getDocumentTitle: (document: { locales?: { title: string }[] }) => document.locales?.[0].title ?? '',
    getSortedAreaList: (document: { areas?: { title: string }[] }) => document.areas?.[0]?.title ?? '',
    getLocaleSmart: (document: { locales?: unknown[] }) => document.locales?.[0] ?? null,
  },
};

const route = (id: number, title: string, extra = {}): C2cDocument =>
  ({ document_id: id, type: 'r', locales: [{ lang: 'fr', title }], ...extra }) as never;
const waypoint = route(10, 'Mont Blanc du Tacul', {
  type: 'w',
  waypoint_type: 'summit',
  elevation: 4248,
  quality: 'good',
});

const mountSheet = (document: C2cDocument, props = {}) =>
  mount(MapDocumentSheet, {
    props: { document, ...props },
    global: {
      plugins: [router],
      config: { globalProperties: globalProperties as never },
      stubs: {
        FaIcon: { props: ['icon'], template: '<i class="fa-stub" :data-icon="icon" />' },
        Thumbnail: { template: '<img class="thumbnail-stub" />' },
        IconDocument: true,
        IconWaypointType: true,
        IconHeightDiffUp: true,
        DocumentRating: { template: '<span class="rating-stub" />' },
        MarkerCondition: true,
        Activities: true,
        MarkerGpsTrace: true,
        MarkerImageCount: true,
        MarkerSoftMobility: true,
        MarkerQuality: true,
      },
    },
  });

const answer = <T>(data: T) => new ApiData(Promise.resolve({ data } as never));

let observed: ((entries: { isIntersecting: boolean }[]) => void) | undefined;

beforeEach(() => {
  observed = undefined;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        observed = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(() => vi.restoreAllMocks());

describe('MapDocumentSheet', () => {
  const stubServices = (full: Record<string, unknown> = {}) => {
    vi.spyOn(c2c.route as DocumentService, 'get').mockReturnValue(answer(full) as never);
    vi.spyOn(c2c.waypoint as DocumentService, 'get').mockReturnValue(answer(full) as never);
    vi.spyOn(c2c.outing as DocumentService, 'get').mockReturnValue(answer(full) as never);
  };

  it('shows a route at once: link, tiles, meta', async () => {
    stubServices();
    const wrapper = mountSheet(
      route(7, 'Éperon de la Brenva', {
        elevation_max: 4810,
        height_diff_up: 1142,
        activities: ['mountain_climbing'],
        orientations: ['SE'],
        quality: 'great',
        geometry: { has_geom_detail: true },
        areas: [{ title: 'Massif du Mont-Blanc' }],
      })
    );

    expect(wrapper.find('h2 a').attributes('href')).toBe('/routes/7');
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('route · Massif du Mont-Blanc');
    expect(wrapper.findAll('.document-sheet-facts > div').map((tile) => tile.find('dt').text())).toEqual([
      'ratings',
      'elevation_max',
      'height_diff_up',
    ]);
    expect(wrapper.find('.rating-stub').exists()).toBe(true);
    expect(wrapper.text()).toContain('4810 m');
    expect(wrapper.text()).toContain('1142 m');
    expect(wrapper.find('.document-sheet-meta').text()).toContain('SE');
    expect(wrapper.find('marker-gps-trace-stub').exists()).toBe(true);
    expect(wrapper.find('.document-sheet-buttons').exists()).toBe(false);
    expect(wrapper.find('.document-sheet-thumbnail').exists()).toBe(false);
  });

  it('shows an outing with its condition, date and author', () => {
    stubServices();
    const wrapper = mountSheet({
      document_id: 5,
      type: 'o',
      locales: [{ lang: 'fr', title: 'Orpierre' }],
      condition_rating: 'good',
      height_diff_up: 160,
      date_end: '2026-10-12',
      author: { name: 'les3asup' },
      img_count: 4,
    } as never);

    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('outing · on 2026-10-12 · les3asup');
    expect(wrapper.findAll('.document-sheet-facts dt').map((label) => label.text())).toEqual([
      'condition_rating',
      'ratings',
      'height_diff_up',
    ]);
    expect(wrapper.find('marker-condition-stub').exists()).toBe(true);
    expect(wrapper.find('.document-sheet-meta').text()).toContain('4');
  });

  it('fills in the thumbnail and the summary when the full document comes', async () => {
    stubServices({
      locales: [{ lang: 'fr', title: 'Éperon', summary: 'A great classic.' }],
      associations: { images: [{ document_id: 3, filename: 'a.jpg' }] },
    });
    const wrapper = mountSheet(route(7, 'Éperon'));
    expect(wrapper.find('.document-sheet-thumbnail').exists()).toBe(false);

    await flushPromises();
    expect((c2c.route as DocumentService).get).toHaveBeenCalledWith(7, 'fr', expect.any(AbortSignal));
    expect(wrapper.find('a.document-sheet-thumbnail').attributes('href')).toBe('/routes/7');
    expect(wrapper.find('.document-sheet-summary').text()).toBe('A great classic.');
  });

  it('drops the answer of a document tapped before', async () => {
    let resolveFirst!: (value: unknown) => void;
    const get = vi
      .spyOn(c2c.route as DocumentService, 'get')
      .mockReturnValueOnce(new ApiData(new Promise<never>((resolve) => (resolveFirst = resolve as never))) as never)
      .mockReturnValueOnce(answer({ associations: { images: [{ document_id: 9 }] } }) as never);
    const wrapper = mountSheet(route(7, 'First'));
    await wrapper.setProps({ document: route(8, 'Second') });
    await flushPromises();

    expect(get).toHaveBeenCalledTimes(2);
    expect((get.mock.calls[0][2] as AbortSignal).aborted).toBe(true);
    resolveFirst({ data: { associations: { images: [{ document_id: 1 }] } } });
    await flushPromises();
    expect(wrapper.find('h2 a').attributes('href')).toBe('/routes/8');
    expect(wrapper.find('.thumbnail-stub').exists()).toBe(true);
  });

  describe('a waypoint', () => {
    const routes = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) =>
        route(from + index, `Route ${from + index}`, { height_diff_up: 300 })
      );

    it('shows its altitude and quality, and its type with its area', async () => {
      stubServices();
      vi.spyOn(c2c.route as DocumentService, 'getAll').mockReturnValue(answer({ documents: [], total: 0 }) as never);
      const wrapper = mountSheet({ ...waypoint, areas: [{ title: 'Massif du Mont-Blanc' }] } as never);

      expect(wrapper.find('.document-sheet-subtitle').text()).toBe('summit · Massif du Mont-Blanc');
      expect(wrapper.findAll('.document-sheet-facts > div').map((tile) => tile.text())).toEqual([
        'elevation 4248 m',
        'quality good',
      ]);
    });

    it('lists its routes, 3 first and more when scrolling, as links', async () => {
      stubServices();
      const getAll = vi.spyOn(c2c.route as DocumentService, 'getAll');
      getAll
        .mockReturnValueOnce(answer({ documents: routes(1, 3), total: 25 }) as never)
        .mockReturnValueOnce(answer({ documents: routes(4, 10), total: 25 }) as never);
      const wrapper = mountSheet(waypoint);
      await flushPromises();

      expect(getAll).toHaveBeenCalledWith({ w: 10, offset: 0, limit: 3, pl: 'fr' }, expect.any(AbortSignal));
      const links = () => wrapper.findAll('.map-document-sheet-routes li a');
      expect(links()).toHaveLength(3);
      expect(links()[0].attributes('href')).toBe('/routes/1');
      expect(wrapper.find('.map-document-sheet-routes').text()).toMatch(/300\s+m/);

      // the end of the list comes into view
      observed!([{ isIntersecting: true }]);
      await flushPromises();
      expect(getAll).toHaveBeenLastCalledWith({ w: 10, offset: 3, limit: 10, pl: 'fr' }, expect.any(AbortSignal));
      expect(links()).toHaveLength(13);
    });

    it('has no more button when the routes are all there', async () => {
      stubServices();
      vi.spyOn(c2c.route as DocumentService, 'getAll').mockReturnValue(
        answer({ documents: routes(1, 2), total: 2 }) as never
      );
      const wrapper = mountSheet(waypoint);
      await flushPromises();
      expect(wrapper.find('.map-document-sheet-more').exists()).toBe(false);
    });

    it('shows the public transport icon when an access waypoint is reachable, and only then', async () => {
      vi.spyOn(c2c.route as DocumentService, 'getAll').mockReturnValue(answer({ documents: [], total: 0 }) as never);
      const full = {
        associations: {
          waypoints: [
            { document_id: 11, waypoint_type: 'parking' },
            { document_id: 12, waypoint_type: 'access' },
          ],
        },
      };
      stubServices(full);
      const isReachable = vi.spyOn(transportService, 'isReachable').mockResolvedValue(true);
      const wrapper = mountSheet(waypoint);
      await flushPromises();
      expect(isReachable).toHaveBeenCalledWith(12);
      expect(wrapper.find('.map-document-sheet-transit [data-icon="bus"]').exists()).toBe(true);

      isReachable.mockResolvedValue(false);
      const other = mountSheet({ ...waypoint, document_id: 13 } as never);
      await flushPromises();
      expect(other.find('.map-document-sheet-transit').exists()).toBe(false);

      // an access waypoint is checked itself
      isReachable.mockClear().mockResolvedValue(true);
      stubServices({});
      const access = mountSheet({ ...waypoint, document_id: 14, waypoint_type: 'access' } as never);
      await flushPromises();
      expect(isReachable).toHaveBeenCalledWith(14);
      expect(access.find('.map-document-sheet-transit').exists()).toBe(true);
    });
  });
});
