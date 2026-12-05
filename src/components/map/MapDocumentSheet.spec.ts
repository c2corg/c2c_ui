import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  it('shows a route at once: link, subtitle with its range, the tiles it has, meta', () => {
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
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('route · Massif du Mont-Blanc');
    expect(tileLabels(wrapper)).toEqual(['ratings', 'height_diff_up', 'elevation_max']);
    expect(wrapper.find('.rating-stub').exists()).toBe(true);
    expect(wrapper.find('.document-sheet-meta').text()).toContain('SE');
    // no quality: what a reader can't act on
    expect(wrapper.text()).not.toContain('quality');
  });

  it('shows no empty tile: no ratings tile for a route without ratings', () => {
    stubFull();
    const wrapper = mountSheet(route(7, 'Tour des Cerces', { height_diff_up: 900, durations: ['2', '3'] }));

    expect(tileLabels(wrapper)).toEqual(['height_diff_up', 'durations']);
    expect(wrapper.text()).toContain('2–3 day(s)');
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

  it('shows the public transport of an access waypoint when it is reachable, and only then', async () => {
    stubFull();
    const isAnyReachable = vi.spyOn(transportService, 'isAnyReachable').mockResolvedValue(true);
    const wrapper = mountSheet(route(10, 'Parking', { type: 'w', waypoint_type: 'access' }));
    await flushPromises();

    expect(isAnyReachable).toHaveBeenCalledWith([10]);
    expect(wrapper.find('.map-document-sheet-transit').text()).toContain('Accessible by public transport');

    isAnyReachable.mockResolvedValue(false);
    await wrapper.setProps({ document: route(11, 'Col', { type: 'w', waypoint_type: 'access' }) });
    await flushPromises();
    expect(wrapper.find('.map-document-sheet-transit').exists()).toBe(false);
  });

  it('fills the tiles from the full document: an associated waypoint has no prominence', async () => {
    stubFull({ prominence: 600 });
    const wrapper = mountSheet(route(10, 'Pointe', { type: 'w', waypoint_type: 'summit', elevation: 3000 }));
    expect(tileLabels(wrapper)).toEqual([]);
    await flushPromises();

    expect(tileLabels(wrapper)).toEqual(['prominence']);
    expect(wrapper.text()).toContain('600 m');
  });

  it('calls an outing soft mobility only when it says so, not when its access is served', async () => {
    stubFull({ associations: { waypoints: [{ document_id: 5, waypoint_type: 'access' }] } });
    vi.spyOn(transportService, 'isAnyReachable').mockResolvedValue(true);
    const wrapper = mountSheet(outing(3, 'Brenva', { public_transport: false }));
    await flushPromises();

    expect(wrapper.find('.map-document-sheet-transit').text()).toContain('Accessible by public transport');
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
