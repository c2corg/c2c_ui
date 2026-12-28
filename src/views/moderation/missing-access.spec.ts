// The routes and huts without access, of the moderation page: the list and its filters, an access linked, a dismissal
import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import MissingAccessItem from './MissingAccessItem.vue';
import MissingAccesses from './MissingAccesses.vue';

import LoadingAnimation from '@/components/generics/LoadingAnimation.vue';
import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import AddLink from '@/components/generics/links/AddLink.vue';
import { ApiData } from '@/js/apis/BaseApi';
import type { DocumentWithoutAccess, SuggestedAccess } from '@/js/apis/c2c/schemas';
import { missingAccessesPage } from '@/js/apis/c2c/schemas';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import documentUtils from '@/js/vue-plugins/document-utils';

const api = vi.hoisted(() => ({
  moderator: { getMissingAccesses: vi.fn(), dismissMissingAccess: vi.fn(), restoreMissingAccess: vi.fn() },
  association: { create: vi.fn(), remove: vi.fn() },
  route: { getCooked: vi.fn() },
  waypoint: { getCooked: vi.fn() },
  // the titles in the language of the user
  getApiLang: (lang: string) => lang,
}));

vi.mock('@/js/apis/c2c', () => ({ default: api }));

const answer = (data: unknown) => new ApiData(Promise.resolve({ data } as never));
const failure = () => new ApiData(Promise.reject(new Error('refused')));

const geometry = { geom: '{"type": "Point", "coordinates": [635956, 5723604]}' };

const access = (id: number, extra: Partial<SuggestedAccess> = {}): SuggestedAccess => ({
  document_id: id,
  title: 'Access ' + id,
  elevation: 1200,
  public_transportation_rating: 'good service',
  geometry,
  distance_km: 1.23,
  access_of: null,
  ...extra,
});

const missing = (id: number, extra: Partial<DocumentWithoutAccess> = {}): DocumentWithoutAccess => ({
  document_id: id,
  document_type: 'r',
  title: 'Route ' + id,
  title_prefix: 'Summit',
  waypoint_type: null,
  areas: [{ document_id: 14, title: 'Vanoise', area_type: 'range' }],
  activities: ['hiking'],
  uses: 3,
  geometry,
  suggestions: [
    access(101, { access_of: { document_id: 50, title: 'Refuge', waypoint_type: 'hut' }, distance_km: null }),
    access(102),
  ],
  dismissed: null,
  ...extra,
});

// jsdom has none: called by the tests, once they have set the heights
let resized: () => void = () => undefined;
vi.stubGlobal(
  'ResizeObserver',
  class {
    constructor(callback: () => void) {
      resized = callback;
    }
    observe() {}
    disconnect() {}
  }
);

const Empty = { render: () => null };

let router: Router;

beforeEach(async () => {
  vi.resetAllMocks();
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/moderation/:tab?', name: 'moderation', component: Empty },
      { path: '/routes/:id/:lang?', name: 'route', component: Empty },
      { path: '/waypoints/add/:lang', name: 'waypoint-add', component: Empty },
      { path: '/waypoints/:id/:lang?', name: 'waypoint', component: Empty },
      { path: '/outings/:id/:lang?', name: 'outing', component: Empty },
    ],
  });
  await router.push('/moderation/missing-access');
});

const global = () => ({
  plugins: [router, documentUtils],
  components: { LoadingAnimation, TranslatedParts, AddLink },
  stubs: {
    FaIcon: true,
    IconDocument: true,
    IconWaypointType: true,
    ActivitiesIcons: true,
    Markdown: { props: ['content'], template: '<div>{{ content }}</div>' },
    LazyMapView: { name: 'LazyMapView', props: ['documents'], template: '<div class="map-stub" />' },
    InputDocument: {
      name: 'InputDocument',
      props: ['documentType', 'waypointType', 'inputId'],
      emits: ['update:modelValue'],
      template: '<input class="input-document" />',
    },
    ContributorLink: { props: ['contributor'], template: '<a>{{ contributor.name }}</a>' },
  },
  directives: { translate: {} },
  config: {
    globalProperties: {
      $gettext: fakeGettext,
      $ngettext: fakeNgettext,
      $user: { lang: 'fr' },
      $language: { current: 'fr' },
      $filters: { uppercaseFirstLetter: (s: string) => s },
      $dateUtils: {
        toLocalizedString: (value: string) => 'date:' + value,
        toLocalizedRange: (start: string, end: string) => `${start}–${end}`,
      },
    } as never,
  },
});

const button = (wrapper: VueWrapper | DOMWrapper<Element>, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text);

describe('MissingAccesses', () => {
  const ranges = [
    { document_id: 14, title: 'Vanoise', documents: 2 },
    { document_id: 15, title: null, documents: 1 },
  ];
  const list = async (documents: DocumentWithoutAccess[], total = documents.length) => {
    api.moderator.getMissingAccesses.mockReturnValue(answer({ total, ranges, documents }));
    const wrapper = mount(MissingAccesses, { global: global() });
    await flushPromises();
    return wrapper;
  };
  const areaOptions = (wrapper: VueWrapper) =>
    wrapper.findAll('#missing-access-area option').map((option) => option.text());
  const selectedArea = (wrapper: VueWrapper) =>
    (wrapper.find('#missing-access-area').element as HTMLSelectElement).selectedOptions[0]?.text.trim();
  const lastCall = () => api.moderator.getMissingAccesses.mock.lastCall;

  it('has the format of the API', () => {
    const page = { total: 1, documents: [missing(1), missing(2, { activities: null, geometry: null, title: null })] };
    expect(missingAccessesPage.safeParse(page).success).toBe(true);
    expect(missingAccessesPage.safeParse({ ...page, ranges }).success).toBe(true);
    // the next pages
    expect(missingAccessesPage.safeParse({ ...page, ranges: null }).success).toBe(true);
  });

  it('lists the routes, then the huts, with the filters in the address', async () => {
    const wrapper = await list([missing(1), missing(2)]);
    expect(lastCall()).toEqual([0, 30, { kind: 'routes', activity: '', area: undefined, dismissed: false }]);
    expect(wrapper.findAll('.missing-access')).toHaveLength(2);
    expect(wrapper.find('.found').text()).toBe('Found: 2');

    await wrapper.find('#missing-access-activity').setValue('hiking');
    await wrapper.find('#missing-access-status').setValue('1');
    await wrapper.find('#missing-access-area').setValue('14');
    await flushPromises();
    expect(lastCall()).toEqual([0, 30, { kind: 'routes', activity: 'hiking', area: 14, dismissed: true }]);
    expect(router.currentRoute.value.query).toEqual({ activity: 'hiking', area: '14', dismissed: '1' });
    expect(selectedArea(wrapper)).toBe('Vanoise (2)');

    // the huts have no activity
    await wrapper.find('.kind-huts').trigger('click');
    await flushPromises();
    expect(lastCall()![2]).toEqual({ kind: 'huts', activity: '', area: 14, dismissed: true });
    expect(router.currentRoute.value.query).toEqual({ kind: 'huts', area: '14', dismissed: '1' });
    expect(wrapper.find('#missing-access-activity').exists()).toBe(false);
  });

  it('shows the loading animation until the first page is there', async () => {
    let respond: (response: unknown) => void = () => undefined;
    api.moderator.getMissingAccesses.mockReturnValue(
      new ApiData(new Promise((resolve) => (respond = resolve)) as never)
    );
    const wrapper = mount(MissingAccesses, { global: global() });
    await flushPromises();
    expect(wrapper.findComponent(LoadingAnimation).exists()).toBe(true);

    respond({ data: { total: 1, ranges, documents: [missing(1)] } });
    await flushPromises();
    expect(wrapper.findComponent(LoadingAnimation).exists()).toBe(false);
  });

  it('lists the climbing sites, without activity', async () => {
    await router.push('/moderation/missing-access?activity=hiking');
    const wrapper = await list([missing(1)]);
    await wrapper.find('.kind-climbing-sites').trigger('click');
    await flushPromises();
    expect(lastCall()![2]).toEqual({ kind: 'climbing_sites', activity: '', area: undefined, dismissed: false });
    expect(router.currentRoute.value.query).toEqual({ kind: 'climbing_sites' });
    expect(wrapper.find('#missing-access-activity').exists()).toBe(false);

    // loaded again with this address
    await list([]);
    expect(lastCall()![2].kind).toBe('climbing_sites');
  });

  it('takes the filters of the address, the unknown ones left out', async () => {
    await router.push('/moderation/missing-access?activity=slacklining&area=14&kind=nope');
    const wrapper = await list([missing(1)]);
    expect(lastCall()![2]).toEqual({ kind: 'routes', activity: '', area: 14, dismissed: false });
    expect(selectedArea(wrapper)).toBe('Vanoise (2)');

    await router.push('/moderation/missing-access');
    await flushPromises();
    expect(lastCall()![2].area).toBeUndefined();
  });

  it('drops the answer of the former filters', async () => {
    let first: (value: unknown) => void = () => undefined;
    api.moderator.getMissingAccesses.mockReturnValueOnce(
      new ApiData(new Promise<never>((resolve) => (first = resolve as never)))
    );
    const wrapper = mount(MissingAccesses, { global: global() });
    api.moderator.getMissingAccesses.mockReturnValue(answer({ total: 1, documents: [missing(2)] }));
    await wrapper.find('.kind-huts').trigger('click');
    await flushPromises();
    first({ data: { total: 1, documents: [missing(1)] } });
    await flushPromises();
    expect(wrapper.findAll('.missing-access').map((item) => item.text().includes('Route 2'))).toEqual([true]);
  });

  it('starts the next page earlier by the documents done, which stay shown', async () => {
    const wrapper = await list([missing(1), missing(2)], 4);
    api.association.create.mockReturnValue(answer({}));
    await wrapper.find('.link').trigger('click');
    await flushPromises();
    expect(wrapper.find('.found').text()).toBe('Found: 3');
    expect(wrapper.findAll('.missing-access')).toHaveLength(2);

    api.moderator.getMissingAccesses.mockReturnValue(answer({ total: 3, documents: [missing(3), missing(4)] }));
    await button(wrapper, 'More')!.trigger('click');
    await flushPromises();
    expect(lastCall()![0]).toBe(1);
    expect(wrapper.findAll('.missing-access')).toHaveLength(4);
    expect(wrapper.find('.found').text()).toBe('Found: 3');
    expect(button(wrapper, 'More')).toBeUndefined();
  });

  /** An answer given later */
  const pending = () => {
    let resolve: (value: unknown) => void = () => undefined;
    const data = new ApiData(new Promise<never>((r) => (resolve = r as never)));
    return { data, answer: (value: unknown) => resolve({ data: value }) };
  };

  it('asks the next page once the change being saved is saved', async () => {
    const wrapper = await list([missing(1), missing(2)], 4);
    const link = pending();
    api.association.create.mockReturnValue(link.data);
    await wrapper.find('.link').trigger('click');
    api.moderator.getMissingAccesses.mockClear();
    api.moderator.getMissingAccesses.mockReturnValue(answer({ total: 3, documents: [missing(3), missing(4)] }));
    await button(wrapper, 'More')!.trigger('click');
    await flushPromises();
    expect(api.moderator.getMissingAccesses).not.toHaveBeenCalled();

    link.answer({});
    await flushPromises();
    expect(api.moderator.getMissingAccesses).toHaveBeenCalledTimes(1);
    expect(lastCall()![0]).toBe(1);
    expect(wrapper.findAll('.missing-access')).toHaveLength(4);
  });

  it('does not wait for a change without answer for ever', async () => {
    const wrapper = await list([missing(1)]);
    vi.useFakeTimers();
    try {
      api.association.create.mockReturnValue(pending().data);
      await wrapper.find('.link').trigger('click');
      api.moderator.getMissingAccesses.mockClear();
      await wrapper.find('.kind-huts').trigger('click');
      await vi.advanceTimersByTimeAsync(4000);
      expect(api.moderator.getMissingAccesses).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1500);
      expect(lastCall()![2].kind).toBe('huts');
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks the next page again when a change was undone meanwhile', async () => {
    const wrapper = await list([missing(1), missing(2)], 5);
    api.association.create.mockReturnValue(answer({}));
    api.association.remove.mockReturnValue(answer({}));
    await wrapper.find('.link').trigger('click');
    await flushPromises();

    const page = pending();
    api.moderator.getMissingAccesses.mockReturnValueOnce(page.data);
    await button(wrapper, 'More')!.trigger('click');
    await flushPromises();
    expect(lastCall()![0]).toBe(1);
    await wrapper.find('.unlink').trigger('click');
    await flushPromises();
    api.moderator.getMissingAccesses.mockReturnValue(answer({ total: 5, documents: [missing(3), missing(4)] }));
    page.answer({ total: 4, documents: [missing(3), missing(4)] });
    await flushPromises();
    expect(lastCall()![0]).toBe(2);
    expect(wrapper.findAll('.missing-access')).toHaveLength(4);
    expect(wrapper.find('.found').text()).toBe('Found: 5');
    // the fifth one is still to come
    expect(button(wrapper, 'More')).toBeDefined();
  });

  it('lists the ranges of the documents, of the first page only', async () => {
    const wrapper = await list([missing(1)], 2);
    expect(areaOptions(wrapper)).toEqual(['All', 'Vanoise (2)', '#15 (1)']);

    api.moderator.getMissingAccesses.mockReturnValue(answer({ total: 2, ranges: null, documents: [missing(2)] }));
    await button(wrapper, 'More')!.trigger('click');
    await flushPromises();
    expect(areaOptions(wrapper)).toEqual(['All', 'Vanoise (2)', '#15 (1)']);
  });

  it('keeps the area chosen when the other filters have no document there', async () => {
    const wrapper = await list([missing(1)]);
    await wrapper.find('#missing-access-area').setValue('14');
    await flushPromises();

    api.moderator.getMissingAccesses.mockReturnValue(answer({ total: 0, ranges: [], documents: [] }));
    await wrapper.find('.kind-huts').trigger('click');
    await flushPromises();
    expect(lastCall()![2].area).toBe(14);
    expect(areaOptions(wrapper)).toEqual(['All', 'Vanoise']);
    expect(selectedArea(wrapper)).toBe('Vanoise');
  });

  it('names an area of the address that is not a range listed', async () => {
    await router.push('/moderation/missing-access?area=16');
    const area = { document_id: 16, title: 'Savoie', area_type: 'admin_limits' };
    const wrapper = await list([missing(1, { areas: [area] })]);
    expect(selectedArea(wrapper)).toBe('Savoie');
  });

  it('tries again after an error', async () => {
    api.moderator.getMissingAccesses.mockReturnValue(failure());
    const wrapper = mount(MissingAccesses, { global: global() });
    await flushPromises();
    expect(wrapper.find('.notification.is-danger').exists()).toBe(true);
    api.moderator.getMissingAccesses.mockReturnValue(answer({ total: 1, documents: [missing(1)] }));
    await button(wrapper, 'Try again')!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.missing-access')).toHaveLength(1);
  });
});

describe('MissingAccessItem', () => {
  const item = (extra: Partial<DocumentWithoutAccess> = {}) =>
    mount(MissingAccessItem, { props: { document: missing(1, extra) }, global: global() });

  it('shows the suggested accesses, with the hut they come from', () => {
    const wrapper = item();
    expect(wrapper.text()).toContain('Summit : Route 1');
    expect(wrapper.text()).toContain('3 outings');
    const [first, second] = wrapper.findAll('.access');
    expect(first!.find('.access-of').text()).toMatch(/Access of\s+Refuge/);
    expect(first!.text()).not.toContain('km');
    expect(second!.text()).toContain('1200 m · 1.2 km · good service');
    expect(second!.find('.access-of').exists()).toBe(false);
  });

  it('links several accesses, and undoes it', async () => {
    api.association.create.mockReturnValue(answer({}));
    api.association.remove.mockReturnValue(answer({}));
    const wrapper = item();
    for (let i = 0; i < 2; i++) {
      await wrapper.find('.link').trigger('click');
      await flushPromises();
    }
    const route = { document_id: 1, type: 'r' };
    expect(api.association.create.mock.calls).toEqual([
      [{ document_id: 101, type: 'w' }, route],
      [{ document_id: 102, type: 'w' }, route],
    ]);
    expect(wrapper.emitted('done')).toHaveLength(1);
    // it has an access now
    expect(wrapper.find('.dismiss').attributes('disabled')).toBeDefined();

    await wrapper.find('.unlink').trigger('click');
    await flushPromises();
    expect(api.association.remove).toHaveBeenCalledWith({ document_id: 101, type: 'w' }, route);
    expect(wrapper.emitted('undone')).toBeUndefined();
    await wrapper.find('.unlink').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('undone')).toHaveLength(1);
  });

  it('tells a refused change, and keeps the access to link', async () => {
    api.association.create.mockReturnValue(failure());
    const wrapper = item();
    await wrapper.find('.link').trigger('click');
    await flushPromises();
    expect(wrapper.find('.failed').exists()).toBe(true);
    expect(wrapper.findAll('.link')).toHaveLength(2);
    expect(wrapper.emitted('done')).toBeUndefined();
  });

  it('shows as linked an access that the API tells linked already', async () => {
    const refusal = (description: string) =>
      new ApiData(Promise.reject({ response: { status: 400, data: { errors: [{ description }] } } }));
    const wrapper = item();
    api.association.create.mockReturnValue(refusal('association (or its back-link) exists already'));
    await wrapper.find('.link').trigger('click');
    await flushPromises();
    expect(wrapper.find('.failed').exists()).toBe(false);
    expect(wrapper.emitted('done')).toHaveLength(1);
    // by someone else: nothing to undo here
    expect(wrapper.find('.access.linked .already-linked').exists()).toBe(true);
    expect(wrapper.find('.unlink').exists()).toBe(false);
  });

  it('shows as not linked an access that the API tells unlinked already', async () => {
    const refusal = (description: string) =>
      new ApiData(Promise.reject({ response: { status: 400, data: { errors: [{ description }] } } }));
    const wrapper = item();
    api.association.create.mockReturnValue(answer({}));
    await wrapper.find('.link').trigger('click');
    await flushPromises();
    api.association.remove.mockReturnValue(refusal('association does not exist'));
    await wrapper.find('.unlink').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('undone')).toHaveLength(1);

    api.association.create.mockReturnValue(refusal('parent document does not exist or is redirected'));
    await wrapper.find('.link').trigger('click');
    await flushPromises();
    expect(wrapper.find('.failed').exists()).toBe(true);
  });

  it('shows the accesses of the waypoints and the three nearest, the others when asked', async () => {
    const ofHut = access(100, { access_of: { document_id: 50, title: 'Refuge', waypoint_type: 'hut' } });
    const wrapper = item({ suggestions: [ofHut, ...[101, 102, 103, 104, 105, 106].map((id) => access(id))] });
    const titles = () => wrapper.findAll('.access .row-text > a').map((a) => a.text());
    const listed = (...ids: number[]) => ids.map((id) => 'Access ' + id);
    expect(titles()).toEqual(listed(100, 101, 102, 103));
    expect(wrapper.find('.more-accesses').text()).toBe('3 more accesses');

    // one of the others, found by its name: with its distance, and once
    await wrapper.find('.search-access').trigger('click');
    const found = { document_id: 105, type: 'w', waypoint_type: 'access', locales: [{ lang: 'fr', title: 'Other' }] };
    wrapper.findComponent({ name: 'InputDocument' }).vm.$emit('update:modelValue', found);
    await flushPromises();
    expect(titles()).toEqual(listed(100, 101, 102, 103, 105));
    expect(wrapper.findAll('.access').at(-1)!.text()).toContain('1.2 km');
    expect(wrapper.find('.more-accesses').text()).toBe('2 more accesses');

    await wrapper.find('.more-accesses').trigger('click');
    expect(titles()).toEqual(listed(100, 101, 102, 103, 104, 105, 106));
    expect(wrapper.find('.more-accesses').exists()).toBe(false);
  });

  it('shows the access near the tracks of the outings, besides the three nearest', () => {
    const wrapper = item({
      suggestions: [access(100, { outings: 2 }), ...[101, 102, 103, 104].map((id) => access(id, { outings: 0 }))],
      outings_without_access: [],
    });
    const rows = wrapper.findAll('.access');
    expect(rows.map((row) => row.find('a').text())).toEqual([100, 101, 102, 103].map((id) => 'Access ' + id));
    expect(rows[0]!.find('.from-tracks').text()).toBe('The tracks of 2 outings start or end nearby');
    expect(rows[1]!.find('.from-tracks').exists()).toBe(false);
    expect(wrapper.find('.to-create').exists()).toBe(false);
  });

  it('tells among how many tracks, for each access near some', () => {
    const suggestions = [4, 1, 0].map((outings, i) => access(100 + i, { outings, outings_with_track: 10 }));
    const texts = item({ suggestions }).findAll('.access');
    expect(texts.map((row) => row.find('.from-tracks').exists() && row.find('.from-tracks').text())).toEqual([
      '4 of the 10 latest tracks start or end nearby',
      '1 of the 10 latest tracks starts or ends nearby',
      false,
    ]);
  });

  it('tells an access may need to be created when no track is near one, until one is linked', async () => {
    api.association.create.mockReturnValue(answer({}));
    const wrapper = item({
      outings_without_access: [
        { document_id: 7, title: 'Outing', date_start: '2026-07-14', date_end: '2026-07-14' },
        { document_id: 8, title: null, date_start: '2026-07-14', date_end: '2026-07-16' },
        // from an older API
        { document_id: 9, title: 'Undated' },
      ],
    });
    const links = wrapper.findAll('.to-create li a');
    expect(links.map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Outing', '/outings/7'],
      ['#8', '/outings/8'],
      ['Undated', '/outings/9'],
    ]);
    expect(wrapper.findAll('.to-create li').map((li) => li.find('.outing-date').exists())).toEqual([true, true, false]);
    expect(wrapper.findAll('.outing-date').map((date) => date.text())).toEqual([
      '· date:2026-07-14',
      '· 2026-07-14–2026-07-16',
    ]);
    expect(wrapper.find('.create-access').attributes('href')).toBe('/waypoints/add/fr?waypoint_type=access');

    await wrapper.find('.link').trigger('click');
    await flushPromises();
    expect(wrapper.find('.to-create').exists()).toBe(false);
  });

  it('has no button for more accesses without any', () => {
    expect(item().find('.more-accesses').exists()).toBe(false);
  });

  it('proposes another access, only an access', async () => {
    const wrapper = item({ suggestions: [] });
    expect(wrapper.text()).toContain('No access within 20 km.');
    await wrapper.find('.search-access').trigger('click');
    const input = wrapper.findComponent({ name: 'InputDocument' });
    expect(input.props('waypointType')).toBe('access');
    const waypoint = { document_id: 7, type: 'w', waypoint_type: 'hut', locales: [{ lang: 'fr', title: 'Prarion' }] };
    input.vm.$emit('update:modelValue', waypoint);
    await flushPromises();
    expect(wrapper.text()).toContain('This waypoint is not an access.');
    expect(wrapper.find('.access').exists()).toBe(false);

    input.vm.$emit('update:modelValue', { ...waypoint, waypoint_type: 'access' });
    await flushPromises();
    expect(wrapper.find('.access').text()).toContain('Prarion');
    expect(wrapper.text()).not.toContain('This waypoint is not an access.');
  });

  it('dismisses with a reason, and undoes it', async () => {
    api.moderator.dismissMissingAccess.mockReturnValue(answer({}));
    api.moderator.restoreMissingAccess.mockReturnValue(answer({}));
    const wrapper = item();
    await wrapper.find('.dismiss').trigger('click');
    await wrapper.find('.dismissal-form input').setValue(' By boat ');
    await wrapper.find('.dismissal-form').trigger('submit');
    await flushPromises();
    expect(api.moderator.dismissMissingAccess).toHaveBeenCalledWith(1, 'By boat');
    expect(wrapper.find('.dismissal').text()).toContain('By boat');
    expect(wrapper.find('.access').exists()).toBe(false);
    expect(wrapper.emitted('done')).toHaveLength(1);

    await wrapper.find('.restore').trigger('click');
    await flushPromises();
    expect(api.moderator.restoreMissingAccess).toHaveBeenCalledWith(1);
    expect(wrapper.findAll('.access')).toHaveLength(2);
    expect(wrapper.emitted('undone')).toHaveLength(1);
  });

  it('shows the reason sent, not the one typed meanwhile', async () => {
    let saved: (value: unknown) => void = () => undefined;
    api.moderator.dismissMissingAccess.mockReturnValue(
      new ApiData(new Promise<never>((resolve) => (saved = resolve as never)))
    );
    const wrapper = item();
    await wrapper.find('.dismiss').trigger('click');
    await wrapper.find('.dismissal-form input').setValue('By boat');
    await wrapper.find('.dismissal-form').trigger('submit');
    await wrapper.find('.dismissal-form input').setValue('By lift');
    saved({ data: {} });
    await flushPromises();
    expect(wrapper.find('.dismissal').text()).toContain('By boat');
    expect(wrapper.find('.dismissal').text()).not.toContain('By lift');
  });

  it('leaves the list of the dismissed ones once restored, linked or not', async () => {
    api.moderator.restoreMissingAccess.mockReturnValue(answer({}));
    api.association.create.mockReturnValue(answer({}));
    api.association.remove.mockReturnValue(answer({}));
    const wrapper = item({
      dismissed: { reason: null, by: { user_id: 3, name: 'alice', forum_username: 'alice' }, at: '2026-12-01' },
    });
    expect(wrapper.find('.dismissal').text()).toContain('alice, date:2026-12-01');
    for (const action of ['.restore', '.link', '.unlink']) {
      await wrapper.find(action).trigger('click');
      await flushPromises();
    }
    expect(wrapper.emitted('done')).toHaveLength(1);
    expect(wrapper.emitted('undone')).toBeUndefined();
  });

  it('shows the access description of a hut when asked, in another language if needed', async () => {
    api.waypoint.getCooked.mockImplementation((id: number, lang: string) =>
      answer({ cooked: { lang, access: lang === 'it' ? '<p>Da Courmayeur</p>' : null }, available_langs: ['fr', 'it'] })
    );
    const wrapper = item({ document_type: 'w', waypoint_type: 'hut' });
    expect(api.waypoint.getCooked).not.toHaveBeenCalled();
    await wrapper.find('.show-description').trigger('click');
    await flushPromises();
    expect(wrapper.find('.document-text [lang=it]').text()).toBe('<p>Da Courmayeur</p>');

    // hidden, then shown again: not loaded again
    const calls = api.waypoint.getCooked.mock.calls.length;
    await wrapper.find('.show-description').trigger('click');
    expect(wrapper.find('.document-text').attributes('style')).toContain('display: none');
    await wrapper.find('.show-description').trigger('click');
    expect(api.waypoint.getCooked).toHaveBeenCalledTimes(calls);
  });

  it('shows the start of the description of a route, and the rest when asked', async () => {
    api.route.getCooked.mockReturnValue(
      answer({ cooked: { lang: 'fr', description: 'Se garer' }, available_langs: [] })
    );
    const wrapper = item();
    expect(wrapper.find('.show-description').text()).toBe('description');
    await wrapper.find('.show-description').trigger('click');
    await flushPromises();
    expect(api.route.getCooked).toHaveBeenCalledWith(1, 'fr');
    const box = wrapper.find('.document-text .text');
    expect(box.text()).toBe('Se garer');
    expect(wrapper.find('.show-more').exists()).toBe(false);

    const heights = (clientHeight: number, scrollHeight: number) => {
      Object.defineProperties(box.element, {
        clientHeight: { value: clientHeight, configurable: true },
        scrollHeight: { value: scrollHeight, configurable: true },
      });
      resized();
      return wrapper.vm.$nextTick();
    };
    await heights(150, 900);
    expect(box.classes()).toContain('is-faded');
    await wrapper.find('.show-more').trigger('click');
    expect(box.classes()).not.toContain('is-clamped');
    // all of it is shown: "Show less" stays
    await heights(900, 900);
    expect(wrapper.find('.show-more').text()).toBe('Show less');
    await wrapper.find('.show-more').trigger('click');
    expect(box.classes()).toContain('is-clamped');
  });

  it('tells a hut without access description from one not loaded', async () => {
    const open = async () => {
      const wrapper = item({ document_type: 'w', waypoint_type: 'hut' });
      await wrapper.find('.show-description').trigger('click');
      await flushPromises();
      return wrapper.find('.document-text').text();
    };
    api.waypoint.getCooked.mockReturnValue(answer({ cooked: { lang: 'fr', access: null }, available_langs: ['fr'] }));
    expect(await open()).toContain('no access description');
    api.waypoint.getCooked.mockReturnValue(failure());
    expect(await open()).toContain('could not be loaded');
  });

  it('loads again, once reopened, a description not loaded', async () => {
    const wrapper = item();
    const toggle = async () => {
      await wrapper.find('.show-description').trigger('click');
      await flushPromises();
    };
    api.route.getCooked.mockReturnValue(failure());
    await toggle();
    expect(wrapper.find('.document-text').text()).toContain('could not be loaded');
    api.route.getCooked.mockReturnValue(answer({ cooked: { lang: 'fr', description: 'Du parking' } }));
    await toggle();
    expect(api.route.getCooked).toHaveBeenCalledTimes(1);
    await toggle();
    expect(wrapper.find('.document-text').text()).toBe('Du parking');
  });

  it('shows the document and its accesses on a map when asked', async () => {
    const wrapper = item();
    expect(wrapper.find('.map-stub').exists()).toBe(false);
    await wrapper.find('.show-map').trigger('click');
    const documents = wrapper.findComponent({ name: 'LazyMapView' }).props('documents') as { type: string }[];
    expect(documents.map(({ type }) => type)).toEqual(['r', 'w', 'w']);
  });
});
