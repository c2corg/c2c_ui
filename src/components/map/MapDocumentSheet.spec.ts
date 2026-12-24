import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import MapDocumentSheet from './MapDocumentSheet.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fakeNgettext } from '@/js/gettext-test-utils';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/routes', name: 'routes', component: { render: () => null } },
    { path: '/outings', name: 'outings', component: { render: () => null } },
    { path: '/routes/:id', name: 'route', component: { render: () => null } },
    { path: '/waypoints/:id', name: 'waypoint', component: { render: () => null } },
    { path: '/outings/:id', name: 'outing', component: { render: () => null } },
    { path: '/:path(.*)*', component: { render: () => null } },
  ],
});

const names: Record<string, string> = { r: 'route', w: 'waypoint', o: 'outing' };
const globalProperties = {
  $gettext: (text: string) => text,
  $ngettext: fakeNgettext,
  $language: { current: 'fr' },
  $filters: { uppercaseFirstLetter: (text: string) => text, stripMarkdown: (text: string) => text },
  $dateUtils: { toLocalizedString: (date: string) => `on ${date}` },
  $documentUtils: {
    getDocumentType: (type: string) => names[type],
    getDocumentTitle: (document: { locales?: { title: string }[]; title?: string }) =>
      document.locales?.[0].title ?? document.title ?? '',
    getLocaleSmart: (document: { locales?: unknown[] }) => document.locales?.[0] ?? null,
    hasRating: (document: { global_rating?: string }) => !!document.global_rating,
  },
};

const route = (id: number, title: string, extra = {}): C2cDocument =>
  ({ document_id: id, type: 'r', locales: [{ lang: 'fr', title }], ...extra }) as never;
const outing = (id: number, title: string, extra = {}) => route(id, title, { type: 'o', ...extra });

const mountSheet = (document: C2cDocument, props = {}) =>
  mount(MapDocumentSheet, {
    props: { document, ...props },
    global: {
      plugins: [router],
      config: { globalProperties: globalProperties as never },
      stubs: {
        FaIcon: true,
        Thumbnail: { template: '<img class="thumbnail-stub" />' },
        IconDocument: true,
        IconWaypointType: true,
        IconActivity: true,
        IconHeightDiffUp: true,
        DocumentRating: { template: '<span class="rating-stub" />' },
        MarkerCondition: true,
        Activities: true,
        MarkerGpsTrace: true,
        MarkerImageCount: true,
        ElevationProfile: { template: '<div />' },
      },
    },
  });

const answer = <T>(data: T) => new ApiData(Promise.resolve({ data } as never));
const stubFull = (full: Record<string, unknown> = {}) => {
  for (const type of ['route', 'waypoint', 'outing'] as const) {
    vi.spyOn(c2c[type] as DocumentService, 'get').mockReturnValue(answer(full) as never);
  }
};
const tileLabels = (wrapper: ReturnType<typeof mountSheet>) =>
  wrapper.findAll('.document-sheet-facts dt').map((dt) => dt.text());

afterEach(() => vi.restoreAllMocks());

describe('MapDocumentSheet', () => {
  it('shows a route at once: its activity, link, subtitle with its range and small facts, the tiles it has', () => {
    stubFull();
    const wrapper = mountSheet(
      route(7, 'Éperon de la Brenva', {
        global_rating: 'D',
        height_diff_up: 1142,
        elevation_max: 4810,
        activities: ['mountain_climbing'],
        orientations: ['SE'],
        quality: 'great',
        areas: [
          { area_type: 'country', title: 'France' },
          { area_type: 'range', title: 'Massif du Mont-Blanc' },
        ],
      })
    );

    expect(wrapper.find('h2 a').attributes('href')).toBe('/routes/7');
    expect(wrapper.find('.document-sheet-icon').html()).toContain('mountain_climbing');
    expect(wrapper.find('.map-document-sheet-subtitle-text').text()).toBe('Massif du Mont-Blanc');
    // alpine: the 4th fact is the orientations; a narrow sheet has no 4th tile, they stay in the subtitle too
    expect(tileLabels(wrapper)).toEqual(['ratings', 'height_diff_up', 'elevation_max', 'orientations']);
    expect(wrapper.find('.map-document-sheet-orientations').text()).toContain('SE');
    expect(wrapper.find('.rating-stub').exists()).toBe(true);
    // the row under the tiles is for public transport only
    expect(wrapper.find('.document-sheet-meta').exists()).toBe(false);
    // no quality: what a reader can't act on
    expect(wrapper.text()).not.toContain('quality');
  });

  it('shows no empty tile: no ratings tile for a route without ratings', () => {
    stubFull();
    const wrapper = mountSheet(route(7, 'Tour des Cerces', { height_diff_up: 900, durations: ['2', '3'] }));

    expect(tileLabels(wrapper)).toEqual(['height_diff_up', 'durations']);
    expect(wrapper.text()).toContain('2–3 days');
  });

  it('picks the facts by activity, and gives the line of the subtitle up when it has nothing to tell', () => {
    stubFull();
    const ski = mountSheet(
      route(8, 'Col des Portes', {
        activities: ['skitouring'],
        global_rating: 'PD+',
        height_diff_up: 1170,
        elevation_max: 2915,
        orientations: ['NW'],
        route_length: 13800,
      })
    );
    expect(tileLabels(ski)).toEqual(['ratings', 'height_diff_up', 'elevation_max', 'orientations']);

    const rock = mountSheet(
      route(9, 'Voie', {
        activities: ['rock_climbing'],
        global_rating: '6a',
        height_diff_difficulties: 200,
        height_diff_up: 300,
      })
    );
    expect(tileLabels(rock)).toEqual(['ratings', 'height_diff_difficulties', 'height_diff_up']);
    // no range, no small fact: no line
    expect(rock.find('.document-sheet-subtitle').exists()).toBe(false);

    // the orientations alone are a tile at hand, not a line of their own
    const bare = mountSheet(route(10, 'Itinéraire', { orientations: ['N'] }));
    expect(tileLabels(bare)).toEqual(['orientations']);
    expect(bare.find('.document-sheet-subtitle').exists()).toBe(false);

    // as the 4th tile, and the only content of the line: the line is the narrow sheet's, hidden by CSS from 22rem up
    const four = mountSheet(
      route(11, 'Itinéraire', {
        activities: ['skitouring'],
        global_rating: 'F',
        height_diff_up: 800,
        elevation_max: 2500,
        orientations: ['N'],
      })
    );
    expect(four.classes()).toContain('is-orientations-only');
    expect(four.find('.map-document-sheet-orientations').exists()).toBe(true);
    // with a range, it is not only them
    const withRange = mountSheet(
      route(12, 'Itinéraire', {
        activities: ['skitouring'],
        global_rating: 'F',
        height_diff_up: 800,
        elevation_max: 2500,
        orientations: ['N'],
        areas: [{ area_type: 'range', title: 'Queyras' }],
      })
    );
    expect(withRange.classes()).not.toContain('is-orientations-only');
  });

  it('lists the last outings of a route with the date, author and conditions, and a link to all', async () => {
    stubFull({
      associations: {
        recent_outings: {
          total: 5,
          documents: [
            outing(1, 'Brenva', { date_end: '2026-06-13', author: { name: 'felix' }, condition_rating: 'excellent' }),
            outing(2, 'Brenva', { date_end: '2026-06-01', quality: 'empty' }),
            outing(3, 'Brenva', {
              date_end: '2026-05-20',
              locales: [{ title: 'Brenva', conditions: '**Bonne** neige' }],
            }),
          ],
        },
      },
    });
    const wrapper = mountSheet(route(7, 'Brenva'));
    await flushPromises();

    const rows = wrapper.findAll('.map-document-sheet-row');
    // an empty outing is not one to read
    expect(rows.map((row) => row.attributes('href'))).toEqual(['/outings/1', '/outings/3']);
    expect(rows[0].text()).toContain('on 2026-06-13');
    expect(rows[0].text()).toContain('felix');
    expect(rows[1].find('.map-document-sheet-conditions').html()).toContain('<strong>Bonne</strong> neige');
    expect(wrapper.find('.map-document-sheet-all').attributes('href')).toBe('/outings?r=7');
  });

  it('shows the elevation profile of a route once its full document, with a track, is there', async () => {
    const line = JSON.stringify({
      type: 'LineString',
      coordinates: [
        [0, 0, 100],
        [100, 100, 200],
      ],
    });
    stubFull({ geometry: { geom_detail: line } });
    const wrapper = mountSheet(route(1, 'Face nord'), {});
    expect(wrapper.find('.map-document-sheet-profile').exists()).toBe(false);
    await flushPromises();
    expect(wrapper.find('.map-document-sheet-profile').exists()).toBe(true);
  });

  it('has no profile for a document without a track', async () => {
    stubFull({ geometry: { geom_detail: null } });
    const wrapper = mountSheet(route(1, 'Face nord'));
    await flushPromises();
    expect(wrapper.find('.map-document-sheet-profile').exists()).toBe(false);
  });

  it('shows an outing with its conditions tile, date and author, and its conditions as summary', async () => {
    stubFull({ locales: [{ title: 'Brenva', conditions: 'Neige dure', summary: 'Belle course' }] });
    const wrapper = mountSheet(
      outing(3, 'Brenva', {
        condition_rating: 'good',
        date_end: '2026-06-13',
        author: { name: 'felix' },
        height_diff_up: 1200,
      })
    );
    await flushPromises();

    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('on 2026-06-13 · felix');
    expect(tileLabels(wrapper)).toEqual(['conditions', 'height_diff_up']);
    expect(wrapper.find('.document-sheet-summary').text()).toBe('Neige dure');
  });

  it('shows a waypoint with its altitude in the subtitle, its routes and a link to all of them', async () => {
    const routes = [1, 2, 3, 4].map((id) => route(id, `Route ${id}`));
    stubFull({ associations: { all_routes: { total: 12, documents: routes }, images: [{ filename: 'a.jpg' }] } });
    const wrapper = mountSheet(route(10, 'Refuge', { type: 'w', waypoint_type: 'hut', elevation: 2135 }));
    await flushPromises();

    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('hut · 2135 m');
    expect(wrapper.find('.thumbnail-stub').exists()).toBe(true);
    expect(wrapper.find('.map-document-sheet-section h3').text()).toBe('Routes · 12');
    expect(wrapper.findAll('.map-document-sheet-row').map((row) => row.attributes('href'))).toEqual([
      '/routes/1',
      '/routes/2',
      '/routes/3',
    ]);
    expect(wrapper.find('.map-document-sheet-all').attributes('href')).toBe('/routes?w=10');
  });

  it('shows the public transport of a document by its rating: served, not unknown nor none', async () => {
    stubFull();
    const wrapper = mountSheet(
      route(10, 'Parking', { type: 'w', waypoint_type: 'access', public_transportation_rating: 'seasonal service' })
    );
    await flushPromises();
    expect(wrapper.find('.map-document-sheet-transit').text()).toContain('Accessible by public transport');

    for (const rating of ['unknown service', 'no service', null]) {
      await wrapper.setProps({ document: route(11, 'Arête', { public_transportation_rating: rating }) });
      await flushPromises();
      expect(wrapper.find('.map-document-sheet-transit').exists()).toBe(false);
    }
  });

  it('fills the tiles from the full document: an associated waypoint has no prominence', async () => {
    stubFull({ prominence: 600 });
    const wrapper = mountSheet(route(10, 'Pointe', { type: 'w', waypoint_type: 'summit', elevation: 3000 }));
    expect(tileLabels(wrapper)).toEqual([]);
    await flushPromises();

    expect(tileLabels(wrapper)).toEqual(['prominence']);
    expect(wrapper.text()).toContain('600 m');
  });

  it('calls an outing soft mobility only when it says so', async () => {
    stubFull();
    const wrapper = mountSheet(outing(3, 'Brenva', { public_transport: false }));
    await flushPromises();

    expect(wrapper.find('.map-document-sheet-transit').exists()).toBe(false);
    await wrapper.setProps({ document: outing(4, 'Brenva', { public_transport: true }) });
    await flushPromises();
    expect(wrapper.find('.map-document-sheet-transit').text()).toContain('Soft mobility outing');
  });

  it('tells the map that a link of a list is followed here, not when it opens elsewhere', async () => {
    stubFull({ associations: { all_routes: { total: 9, documents: [1, 2, 3, 4].map((id) => route(id, `R${id}`)) } } });
    const wrapper = mountSheet(route(10, 'Refuge', { type: 'w', waypoint_type: 'hut' }));
    await flushPromises();

    await wrapper.find('.map-document-sheet-all').trigger('click', { ctrlKey: true });
    expect(wrapper.emitted('open')).toBeUndefined();
    await wrapper.find('.map-document-sheet-all').trigger('click');
    await wrapper.find('.map-document-sheet-row').trigger('click');
    expect(wrapper.emitted('open')).toHaveLength(2);
  });

  it('drops the answer of a document tapped before', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    vi.spyOn(c2c.route as DocumentService, 'get')
      .mockReturnValueOnce(new ApiData(new Promise((resolve) => (resolveFirst = resolve)) as never) as never)
      .mockReturnValueOnce(answer({ locales: [{ title: 'B', summary: 'second' }] }) as never);
    const wrapper = mountSheet(route(1, 'A'));
    await wrapper.setProps({ document: route(2, 'B') });
    await flushPromises();
    resolveFirst({ data: { locales: [{ title: 'A', summary: 'first' }] } });
    await flushPromises();

    expect(wrapper.find('.document-sheet-summary').text()).toBe('second');
  });
});
