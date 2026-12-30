// The accesses suggested in the form of a route without any: the panel, the reminder and what they read (the
// composable of the route form)
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';

import AccessPanel from './AccessPanel.vue';
import AccessReminder from './AccessReminder.vue';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import { ApiData } from '@/js/apis/BaseApi';
import { accessSuggestions, type SuggestedAccess } from '@/js/apis/c2c/schemas';
import { PAUSE_MS, useAccessSuggestions } from '@/js/composables/access-suggestions';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import documentUtils, { type C2cDocument } from '@/js/vue-plugins/document-utils';

const api = vi.hoisted(() => ({ getAccessSuggestions: vi.fn(), getApiLang: (lang: string) => lang }));
vi.mock('@/js/apis/c2c', () => ({ default: api }));

const settings = vi.hoisted(() => ({ isMobileShell: false }));
vi.mock('@/stores/app-settings', () => ({ useAppSettingsStore: () => settings }));

const geom = '{"type": "Point", "coordinates": [635956, 5723604]}';

// the same in longitude and latitude
const START = [expect.closeTo(5.71289, 5), expect.closeTo(45.64476, 5)];

const suggested = (id: number, extra: Partial<SuggestedAccess> = {}): SuggestedAccess => ({
  document_id: id,
  title: 'Access ' + id,
  elevation: 1200,
  public_transportation_rating: 'good service',
  geometry: { geom },
  distance_km: 1.23,
  access_of: null,
  outings: 0,
  ...extra,
});

const waypoint = (id: number, waypoint_type: string) =>
  ({ document_id: id, type: 'w', waypoint_type, locales: [{ lang: 'fr', title: 'W' + id }] }) as unknown as C2cDocument;

const answer = (accesses: SuggestedAccess[]) => {
  const data = { accesses };
  expect(accessSuggestions.safeParse(data).success).toBe(true);
  api.getAccessSuggestions.mockReturnValue(new ApiData(Promise.resolve({ data } as never)));
};

const open = async (extra: Partial<C2cDocument> = {}, waypoints: C2cDocument[] = [waypoint(5, 'summit')]) => {
  const document = ref<C2cDocument | undefined>({
    type: 'r',
    document_id: 1,
    activities: ['hiking'],
    main_waypoint_id: 5,
    geometry: { geom, geom_detail: null },
    associations: { waypoints },
    ...extra,
  } as C2cDocument);
  const Form = defineComponent({
    setup() {
      const access = useAccessSuggestions(document);
      return () =>
        access.shown.value
          ? h('div', [
              h(AccessPanel, { access, document: document.value! }),
              h(AccessReminder, { linked: access.linked.value.length }),
            ])
          : h('div');
    },
  });
  const wrapper = mount(Form, {
    global: {
      plugins: [documentUtils],
      components: { TranslatedParts },
      stubs: {
        FaIcon: true,
        RouterLink: RouterLinkStub,
        AccessCreation: { name: 'AccessCreation', props: ['reached'], template: '<form />' },
        LazyMapView: { name: 'LazyMapView', props: ['documents'], template: '<div class="map-stub" />' },
        InputDocument: { name: 'InputDocument', emits: ['update:modelValue'], template: '<input />' },
      },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $user: { lang: 'fr' },
          $language: { current: 'fr' },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, document };
};

const lastRequest = () => api.getAccessSuggestions.mock.lastCall?.[0];

beforeEach(() => {
  setActivePinia(createPinia());
  api.getAccessSuggestions.mockReset();
  settings.isMobileShell = false;
});
afterEach(() => vi.useRealTimers());

describe('the accesses suggested in the route form', () => {
  it('lists the first three, then the others, numbered on the map', async () => {
    answer([suggested(101, { outings: 2, outings_with_track: 3 }), suggested(102), suggested(103), suggested(104)]);
    const { wrapper } = await open();

    // from its point, and the route saved
    expect(lastRequest()).toEqual({ position: START, waypoints: [5], route: 1 });
    expect(wrapper.findAll('.row')).toHaveLength(3);
    expect(wrapper.find('.question').text()).toContain('When no suggested access matches, you can create a new one.');
    expect(wrapper.find('.question .create-new').exists()).toBe(true);
    expect(wrapper.find('.row').text()).toContain('2 of the 3 latest tracks start or end nearby');
    expect(wrapper.find('.row').text()).toContain('1200 m · 1.2 km · good service');

    await wrapper.find('.more-accesses').trigger('click');
    expect(wrapper.findAll('.row')).toHaveLength(4);
    expect(wrapper.find('.more-accesses').exists()).toBe(false);
    const documents = wrapper.findComponent({ name: 'LazyMapView' }).props('documents') as C2cDocument[];
    expect(documents.map((d) => d.properties?.number)).toEqual([undefined, 1, 2, 3, 4]);
  });

  it('adds an access to the form and takes it out, without asking again nor saving', async () => {
    answer([suggested(101), suggested(102)]);
    const { wrapper, document } = await open();
    expect(wrapper.find('.access-reminder').text()).toContain('No access linked yet.');

    await wrapper.find('.link').trigger('click');
    expect(document.value!.associations!.waypoints!.map((w) => w.document_id)).toEqual([5, 101]);
    expect(document.value!.associations!.waypoints![1]).toMatchObject({ type: 'w', waypoint_type: 'access' });
    expect(wrapper.find('.question').text()).toContain('Access added');
    expect(wrapper.find('.access-reminder').text()).toBe('1 access added. It is saved with this page.');
    // the same rows, at the same place
    expect(wrapper.findAll('.row')).toHaveLength(2);

    await wrapper.find('.unlink').trigger('click');
    expect(document.value!.associations!.waypoints!.map((w) => w.document_id)).toEqual([5]);
    expect(wrapper.find('.question').text()).toContain('Where does this route start?');
    await flushPromises();
    expect(api.getAccessSuggestions).toHaveBeenCalledTimes(1);
  });

  it('adds an access found by its name, not another waypoint', async () => {
    answer([suggested(101)]);
    const { wrapper, document } = await open();
    await wrapper.find('.search-access').trigger('click');
    const input = wrapper.findComponent({ name: 'InputDocument' });

    input.vm.$emit('update:modelValue', waypoint(7, 'hut'));
    await nextTick();
    expect(wrapper.text()).toContain('This waypoint is not an access.');
    expect(document.value!.associations!.waypoints).toHaveLength(1);

    input.vm.$emit('update:modelValue', waypoint(8, 'access'));
    await nextTick();
    expect(wrapper.findAll('.row').at(1)!.text()).toContain('W8');
    expect(wrapper.findAll('.unlink')).toHaveLength(1);
    expect(wrapper.findComponent({ name: 'InputDocument' }).exists()).toBe(false);
  });

  it.each([
    ['with an access', {}, [waypoint(5, 'summit'), waypoint(6, 'access')]],
    ['of a slackline', { activities: ['slacklining'] }, undefined],
    ['of a climbing site', {}, [waypoint(5, 'climbing_outdoor')]],
    ['of an ice climbing waterfall', { activities: ['ice_climbing'] }, [waypoint(5, 'waterfall')]],
  ] as [string, Partial<C2cDocument>, C2cDocument[] | undefined][])(
    'shows nothing and asks nothing for a route %s',
    async (_, extra, waypoints) => {
      const { wrapper } = await open(extra, waypoints);
      expect(wrapper.find('.access-panel').exists()).toBe(false);
      expect(wrapper.find('.access-reminder').exists()).toBe(false);
      expect(api.getAccessSuggestions).not.toHaveBeenCalled();
    }
  );

  const place = (waypoint_type: string, extra: Partial<C2cDocument> = {}) =>
    open({ type: 'w', waypoint_type, main_waypoint_id: undefined, activities: undefined, ...extra } as C2cDocument, []);

  it.each([
    ['hut', 'Where do people leave from to reach this hut?'],
    ['climbing_outdoor', 'Where do people leave from to reach this climbing site?'],
  ])('suggests the nearest accesses of a %s, from its place only', async (waypoint_type, question) => {
    answer([suggested(101)]);
    const { wrapper, document } = await place(waypoint_type);
    expect(lastRequest()).toEqual({ position: START, waypoints: [] });
    expect(wrapper.find('.question').text()).toContain(question);

    await wrapper.find('.link').trigger('click');
    expect(document.value!.associations!.waypoints!.map((w) => w.document_id)).toEqual([101]);
    await wrapper.find('.unlink').trigger('click');
    expect(document.value!.associations!.waypoints).toEqual([]);
  });

  it('keeps the form of a new access open when the route needs none any more, and links what it saves', async () => {
    answer([suggested(101)]);
    const { wrapper, document } = await open();
    const form = () => wrapper.findComponent({ name: 'AccessCreation' });
    await wrapper.find('.create-new').trigger('click');
    form().vm.$emit('update:saving', true);

    // reached through its climbing site
    document.value!.associations!.waypoints!.push(waypoint(6, 'climbing_outdoor'));
    document.value!.main_waypoint_id = 6;
    await nextTick();
    expect(form().exists()).toBe(true);

    form().vm.$emit('update:saving', false);
    form().vm.$emit('created', { ...waypoint(200, 'access'), geometry: { geom } });
    await nextTick();
    expect(document.value!.associations!.waypoints!.map((w) => w.document_id)).toEqual([5, 6, 200]);
    expect(wrapper.find('.question').exists()).toBe(false);
  });

  it('links the access created in the form it opens', async () => {
    answer([suggested(101)]);
    const { wrapper, document } = await open();
    const form = () => wrapper.findComponent({ name: 'AccessCreation' });
    expect(form().exists()).toBe(false);

    await wrapper.find('.create-new').trigger('click');
    expect(form().props('reached')).toStrictEqual(document.value);
    expect(wrapper.find('.create-access').attributes('aria-expanded')).toBe('true');
    // one map at a time
    expect(wrapper.find('.map-stub').exists()).toBe(false);

    // closed while it saves, the access would be published but not linked
    form().vm.$emit('update:saving', true);
    await nextTick();
    await wrapper.find('.create-access').trigger('click');
    expect(form().exists()).toBe(true);
    form().vm.$emit('update:saving', false);

    form().vm.$emit('created', { ...waypoint(200, 'access'), geometry: { geom } });
    await nextTick();
    expect(form().exists()).toBe(false);
    expect(document.value!.associations!.waypoints!.map((w) => w.document_id)).toEqual([5, 200]);
    expect(wrapper.find('.question').text()).toContain('Access added');
  });

  it('suggests the accesses of a waterfall with an ice climbing route', async () => {
    answer([suggested(101)]);
    const all_routes = { total: 1, documents: [{ document_id: 9, activities: ['ice_climbing'] }] } as never;
    const { wrapper } = await place('waterfall', { associations: { waypoints: [], all_routes } });
    expect(wrapper.find('.access-panel').exists()).toBe(true);
  });

  it.each([
    ['a summit', 'summit', {}],
    ['an indoor climbing site', 'climbing_indoor', {}],
    ['a waterfall without ice climbing', 'waterfall', {}],
    ['a sector', 'climbing_outdoor', { associations: { waypoints: [waypoint(8, 'climbing_outdoor')] } }],
    [
      'a hut whose access is its child',
      'hut',
      { associations: { waypoints: [], waypoint_children: [waypoint(8, 'access')] } },
    ],
  ] as [string, string, Partial<C2cDocument>][])('shows nothing for %s', async (_, waypoint_type, extra) => {
    const { wrapper } = await place(waypoint_type, extra);
    expect(wrapper.find('.access-panel').exists()).toBe(false);
    expect(api.getAccessSuggestions).not.toHaveBeenCalled();
  });

  it('waits for a new route to be on the map, then follows its start after a pause', async () => {
    vi.useFakeTimers();
    answer([suggested(101)]);
    const { wrapper, document } = await open(
      { document_id: undefined, geometry: { geom: null, geom_detail: null } },
      []
    );
    expect(wrapper.find('.question').text()).toContain('Place the route on the map');
    expect(api.getAccessSuggestions).not.toHaveBeenCalled();

    const track = (x: number) => `{"type": "LineString", "coordinates": [[${x}, 5723604, 900], [700000, 5723604]]}`;
    document.value!.geometry!.geom_detail = track(635956);
    await flushPromises();
    expect(lastRequest()).toEqual({ position: START, waypoints: [], route: undefined });
    expect(wrapper.findAll('.row')).toHaveLength(1);

    for (const x of [640000, 650000]) {
      document.value!.geometry!.geom_detail = track(x);
      await flushPromises();
    }
    expect(api.getAccessSuggestions).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PAUSE_MS);
    expect(api.getAccessSuggestions).toHaveBeenCalledTimes(2);
    expect(lastRequest().position[0]).toBeCloseTo(5.839, 3);
  });

  it('offers the search when nothing is near, and a retry when the API does not answer', async () => {
    api.getAccessSuggestions.mockReturnValue(new ApiData(Promise.reject(new Error('down'))));
    const { wrapper } = await open();
    expect(wrapper.find('.question').text()).toContain('The suggestions are unavailable for now.');
    expect(wrapper.find('.search-access').text()).toBe('Search for an access');

    answer([]);
    await wrapper.find('.retry').trigger('click');
    await flushPromises();
    expect(wrapper.find('.question').text()).toBe('Where does this route start? No access within 20 km.');
    expect(wrapper.find('.retry').exists()).toBe(false);
    expect(wrapper.find('.show-map').exists()).toBe(false);
  });

  it('keeps the map closed on a phone', async () => {
    settings.isMobileShell = true;
    answer([suggested(101)]);
    const { wrapper } = await open();
    expect(wrapper.find('.map-stub').exists()).toBe(false);
    await wrapper.find('.show-map').trigger('click');
    expect(wrapper.find('.map-stub').exists()).toBe(true);
  });
});
