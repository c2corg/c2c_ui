// The access of the route asked to the author of a new outing: when, on which access, and what the answers do
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RouteAccessCard from './RouteAccessCard.vue';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import { ApiData } from '@/js/apis/BaseApi';
import type { Outing, SuggestedAccess } from '@/js/apis/c2c/schemas';
import { fromLonLat } from '@/js/geo/projection';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import documentUtils from '@/js/vue-plugins/document-utils';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const api = vi.hoisted(() => ({
  route: { get: vi.fn() },
  association: { create: vi.fn() },
  getAccessSuggestions: vi.fn(),
  userProfile: { updateUiPreferences: vi.fn(), uiPreferences: vi.fn() },
  getApiLang: (lang: string) => lang,
}));
vi.mock('@/js/apis/c2c', () => ({ default: api }));

const user = vi.hoisted(() => ({ id: 7 as number | null, isLogged: true, onAccountPreferences: () => undefined }));
vi.mock('@/stores/user', () => ({ useUserStore: () => user }));

// loaded when asked
vi.mock('@/views/wiki/edition/utils/AccessCreation.vue', () => ({
  __esModule: true,
  default: {
    name: 'AccessCreation',
    props: ['reached', 'notice', 'saving'],
    emits: ['created', 'cancel', 'update:saving'],
    template: '<div />',
  },
}));

const answer = (data: unknown) => new ApiData(Promise.resolve({ data } as never));
const refusal = (error: unknown) => new ApiData(Promise.reject(error));

const NOW = new Date('2026-12-28T20:00:00Z');
const START = [6, 45];
const END = [6.1, 45.1];
// about 111 m by thousandth of latitude
const point = ([lon, lat]: number[], north = 0) =>
  JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat + north]) });
const track = JSON.stringify({ type: 'LineString', coordinates: [START, END].map(fromLonLat) });

const suggested = (id: number, geom: string, extra: Partial<SuggestedAccess> = {}): SuggestedAccess => ({
  document_id: id,
  title: 'Access ' + id,
  elevation: 1200,
  public_transportation_rating: null,
  geometry: { geom },
  distance_km: 1.23,
  access_of: null,
  outings: 1,
  outings_with_track: 2,
  ...extra,
});

const outing = (extra: object = {}) =>
  ({
    document_id: 12,
    type: 'o',
    activities: ['hiking'],
    author: { user_id: 7, name: 'Me', created_at: '2026-12-28T18:00:00+00:00' },
    geometry: { geom: null, geom_detail: track },
    associations: { routes: [{ document_id: 1 }] },
    ...extra,
  }) as unknown as Outing;

const route = (waypoint_type = 'summit') => ({
  document_id: 1,
  type: 'r',
  activities: ['hiking'],
  main_waypoint_id: 5,
  locales: [{ lang: 'fr', title: 'Normal route' }],
  associations: { waypoints: [{ document_id: 5, type: 'w', waypoint_type }] },
});

const open = async (document = outing()) => {
  const wrapper = mount(RouteAccessCard, {
    props: { outing: document },
    global: {
      plugins: [documentUtils],
      components: { TranslatedParts },
      stubs: {
        FaIcon: true,
        RouterLink: RouterLinkStub,
        LazyMapView: { name: 'LazyMapView', props: ['documents'], template: '<div />' },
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
  return wrapper;
};
const isAsked = async (document?: Outing) => (await open(document)).find('.route-access-card').exists();

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  window.localStorage.clear();
  setActivePinia(createPinia());
  vi.clearAllMocks();
  user.id = 7;
  user.isLogged = true;
  api.userProfile.updateUiPreferences.mockImplementation(() => refusal(new Error('no network')));
  api.userProfile.uiPreferences.mockImplementation(() => refusal(new Error('no network')));
  api.route.get.mockImplementation(() => answer(route()));
  api.association.create.mockImplementation(() => answer({}));
  api.getAccessSuggestions.mockImplementation(() =>
    answer({ accesses: [suggested(101, point(START, 0.001)), suggested(102, point(START, 0.1))] })
  );
});
afterEach(() => vi.useRealTimers());

describe('the question on the access of the route', () => {
  it('asks about the access near the start of the track', async () => {
    const wrapper = await open();

    expect(api.getAccessSuggestions).toHaveBeenCalledWith({
      position: START.map((value) => expect.closeTo(value, 6)),
      waypoints: [5],
      route: 1,
    });
    expect(wrapper.find('.question').text()).toContain('Does the route “Normal route” start here?');
    expect(wrapper.find('.question').text()).toContain('your track starts 110 m from this one.');
    expect(wrapper.find('.collaborative').text()).toBe(
      'A route is a collaborative document, under the CC BY-SA licence: everyone can complete it.'
    );
    expect(wrapper.find('.answer').text()).toContain('Access 101');
    expect(wrapper.find('.answer').text()).toContain('1 of the 2 latest tracks starts or ends nearby');
  });

  it('asks about the access near the end when the start has none', async () => {
    api.getAccessSuggestions.mockReturnValue(answer({ accesses: [suggested(101, point(END, 0.002))] }));
    const wrapper = await open();

    expect(wrapper.find('.question').text()).toContain('end here?');
    expect(wrapper.find('.question').text()).toContain('your track ends 220 m from this one.');
  });

  it.each([
    ['of someone else', { author: { user_id: 8, name: 'Other', created_at: '2026-12-28T18:00:00Z' } }],
    ['created days ago', { author: { user_id: 7, name: 'Me', created_at: '2026-12-26T18:00:00Z' } }],
    ['without its creation date', { author: { user_id: 7, name: 'Me' } }],
    ['without track', { geometry: { geom: null, geom_detail: null } }],
    ['of several routes', { associations: { routes: [{ document_id: 1 }, { document_id: 2 }] } }],
    ['without route', { associations: { routes: [] } }],
  ])('does not ask, nor call the API, on an outing %s', async (_, extra) => {
    expect(await isAsked(outing(extra))).toBe(false);
    expect(api.route.get).not.toHaveBeenCalled();
  });

  it('does not ask a visitor', async () => {
    user.id = null;
    user.isLogged = false;
    expect(await isAsked(outing({ author: null }))).toBe(false);
  });

  it.each(['access', 'climbing_outdoor'])('does not ask when the route has a waypoint: %s', async (type) => {
    api.route.get.mockReturnValue(answer(route(type)));
    expect(await isAsked()).toBe(false);
    expect(api.getAccessSuggestions).not.toHaveBeenCalled();
  });

  it('does not ask, nor remember it, when a moderator told that the route needs no access', async () => {
    api.getAccessSuggestions.mockReturnValue(
      answer({ accesses: [suggested(101, point(START, 0.001))], dismissed: true })
    );
    expect(await isAsked()).toBe(false);
    expect(useSyncedPreferencesStore().get('route_question.asked')).toBeUndefined();
  });

  it('does not ask on an outing where a photo was asked', async () => {
    useSyncedPreferencesStore().set('route_question.photo_asked', [[1, 12]]);
    expect(await isAsked()).toBe(false);
  });

  it('tells the page whether it asks, once it knows: another question may be asked else', async () => {
    const wrapper = await open();
    expect(wrapper.emitted('asked')).toEqual([[null], [true]]);
    await wrapper.find('.link').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('asked')).toHaveLength(2);

    api.route.get.mockReturnValue(answer(route('access')));
    expect(
      (await open(outing({ document_id: 13, associations: { routes: [{ document_id: 2 }] } }))).emitted('asked')
    ).toEqual([[null], [false]]);
    expect((await open(outing({ geometry: null }))).emitted('asked')).toEqual([[false]]);
  });

  it('does not ask when the API does not answer', async () => {
    api.getAccessSuggestions.mockImplementation(() => refusal(new Error('down')));
    expect(await isAsked()).toBe(false);
  });

  it('asks again on the same outing until it is answered, not on another one of the route', async () => {
    expect(await isAsked()).toBe(true);
    expect(await isAsked()).toBe(true);
    expect(await isAsked(outing({ document_id: 13 }))).toBe(false);
  });
});

describe('the answers', () => {
  it('links the access, and thanks', async () => {
    const wrapper = await open();
    await wrapper.find('.link').trigger('click');
    await flushPromises();

    expect(api.association.create).toHaveBeenCalledWith({ document_id: 101, type: 'w' }, { document_id: 1, type: 'r' });
    expect(wrapper.text()).toContain('Access added');
    expect(wrapper.find('.footer').exists()).toBe(false);
    expect(await isAsked()).toBe(false);
  });

  it('takes a link someone made meanwhile as done', async () => {
    const description = 'association (or its back-link) exists already';
    api.association.create.mockImplementation(() =>
      refusal({ response: { status: 400, data: { errors: [{ description }] } } })
    );
    const wrapper = await open();
    await wrapper.find('.link').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Access added');
  });

  it('closes the other choices while it links', async () => {
    let done!: (value: unknown) => void;
    api.association.create.mockImplementation(() => new ApiData(new Promise((resolve) => (done = resolve)) as never));
    const wrapper = await open();
    await wrapper.find('.other-access').trigger('click');
    await wrapper.find('.link').trigger('click');

    expect(wrapper.find('.others').exists()).toBe(false);
    expect(wrapper.find('.other-access').attributes('disabled')).toBeDefined();
    done({ data: {} });
    await flushPromises();
    expect(wrapper.text()).toContain('Access added');
  });

  it('remembers the answer for its author only, not for who signed in meanwhile', async () => {
    let done!: (value: unknown) => void;
    api.association.create.mockImplementation(() => new ApiData(new Promise((resolve) => (done = resolve)) as never));
    const wrapper = await open();
    const asked = () => useSyncedPreferencesStore().get('route_question.asked');
    await wrapper.find('.link').trigger('click');
    user.id = 8;
    done({ data: {} });
    await flushPromises();
    expect(asked()).toEqual([[1, 12]]);
  });

  it('keeps the question when the link fails', async () => {
    api.association.create.mockImplementation(() => refusal(new Error('down')));
    const wrapper = await open();
    await wrapper.find('.link').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role=alert]').text()).toContain('could not be linked');
    expect(wrapper.find('.link').attributes('disabled')).toBeUndefined();
  });

  it('asks about another access found by its name, before linking it', async () => {
    const wrapper = await open();
    await wrapper.find('.other-access').trigger('click');
    const search = wrapper.findComponent({ name: 'InputDocument' });

    search.vm.$emit('update:modelValue', { document_id: 5, type: 'w', waypoint_type: 'summit' });
    await flushPromises();
    expect(wrapper.find('[role=alert]').text()).toBe('This waypoint is not an access.');

    const locales = [{ lang: 'fr', title: 'Far car park' }];
    search.vm.$emit('update:modelValue', {
      document_id: 200,
      type: 'w',
      waypoint_type: 'access',
      locales,
      geometry: { geom: point(START, 0.1) },
    });
    await flushPromises();
    expect(api.association.create).not.toHaveBeenCalled();
    expect(wrapper.find('.answer').text()).toContain('Far car park');
    expect(wrapper.find('.question').text()).not.toContain('your track');

    await wrapper.find('.link').trigger('click');
    expect(api.association.create.mock.lastCall![0].document_id).toBe(200);
  });

  it('makes a pause of a week after "Not now", and does not ask about this route again', async () => {
    const wrapper = await open();
    await wrapper.find('.not-now').trigger('click');
    expect(wrapper.find('.route-access-card').exists()).toBe(false);

    const later = (id: number, day: string) =>
      outing({
        document_id: 20 + id,
        author: { user_id: 7, name: 'Me', created_at: day },
        associations: { routes: [{ document_id: id }] },
      });
    vi.setSystemTime('2027-01-03T20:00:00Z');
    expect(await isAsked(later(2, '2027-01-03T19:00:00Z'))).toBe(false);
    vi.setSystemTime('2027-01-05T20:00:00Z');
    expect(await isAsked(later(1, '2027-01-05T19:00:00Z'))).toBe(false);
    expect(await isAsked(later(2, '2027-01-05T19:00:00Z'))).toBe(true);
  });

  it('never asks again once told so, kept with the preferences of the user', async () => {
    const wrapper = await open();
    await wrapper.find('.never-again').trigger('click');

    expect(wrapper.find('.route-access-card').exists()).toBe(false);
    expect(useSyncedPreferencesStore().get('route_question.off')).toBe(true);
    // sent to the account, for the other devices
    expect(api.userProfile.updateUiPreferences).toHaveBeenCalledWith(
      expect.objectContaining({ 'route_question.off': true })
    );
    expect(await isAsked(outing({ document_id: 13, associations: { routes: [{ document_id: 2 }] } }))).toBe(false);
  });
});

describe('an access to create', () => {
  const created = {
    document_id: 300,
    type: 'w',
    waypoint_type: 'access',
    elevation: 900,
    locales: [{ lang: 'fr', title: 'New car park' }],
    geometry: { geom: point(START) },
  };
  const openForm = async () => {
    api.getAccessSuggestions.mockReturnValue(answer({ accesses: [suggested(102, point(START, 0.1))] }));
    const wrapper = await open();
    await wrapper.find('.create-access').trigger('click');
    await vi.waitFor(() => expect(wrapper.findComponent({ name: 'AccessCreation' }).exists()).toBe(true));
    return { wrapper, form: () => wrapper.findComponent({ name: 'AccessCreation' }) };
  };

  it('asks where the route starts when no access is near the track', async () => {
    api.getAccessSuggestions.mockReturnValue(answer({ accesses: [suggested(102, point(START, 0.1))] }));
    const wrapper = await open();

    expect(wrapper.find('.question').text()).toContain('Where does the route “Normal route” start?');
    expect(wrapper.find('.link').exists()).toBe(false);
    expect(wrapper.find('.other-access').text()).toBe('Search for an access');
  });

  it('opens the form at the start of the track, and links the access once created', async () => {
    const { wrapper, form } = await openForm();
    expect(form().props('reached')).toMatchObject({ type: 'r', geometry: { geom_detail: track } });
    expect(form().props('notice')).toContain('public place');
    expect(wrapper.find('.footer').exists()).toBe(false);

    form().vm.$emit('created', created);
    await flushPromises();
    expect(api.association.create).toHaveBeenCalledExactlyOnceWith(
      { document_id: 300, type: 'w' },
      { document_id: 1, type: 'r' }
    );
    expect(wrapper.text()).toContain('Access added');
  });

  it('keeps the access created when its link fails, to link it again and not create it twice', async () => {
    api.association.create.mockImplementationOnce(() => refusal(new Error('down')));
    const { wrapper, form } = await openForm();
    form().vm.$emit('created', created);
    await flushPromises();

    expect(form().exists()).toBe(false);
    expect(wrapper.find('.answer').text()).toContain('New car park');
    expect(wrapper.find('[role=alert]').text()).toContain('could not be linked');

    await wrapper.find('.link').trigger('click');
    await flushPromises();
    expect(api.association.create.mock.lastCall![0].document_id).toBe(300);
    expect(wrapper.text()).toContain('Access added');
  });

  it('keeps the access to link again when the questions are turned off on another device meanwhile', async () => {
    api.association.create.mockImplementation(() => refusal(new Error('down')));
    const { wrapper, form } = await openForm();
    useSyncedPreferencesStore().set('route_question.off', true);
    form().vm.$emit('created', created);
    await flushPromises();
    expect(wrapper.find('.answer').text()).toContain('New car park');
    expect(wrapper.find('.link').exists()).toBe(true);

    await wrapper.find('.not-now').trigger('click');
    expect(wrapper.find('.route-access-card').exists()).toBe(false);
  });

  it('does not link the access created in the name of who signed in meanwhile', async () => {
    const { wrapper, form } = await openForm();
    user.id = 8;
    form().vm.$emit('created', created);
    await flushPromises();
    expect(api.association.create).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('Access added');
  });

  it('keeps the form open when the questions are turned off on another device meanwhile', async () => {
    const { wrapper, form } = await openForm();
    useSyncedPreferencesStore().set('route_question.off', true);
    await flushPromises();
    expect(form().exists()).toBe(true);

    form().vm.$emit('cancel');
    await flushPromises();
    expect(wrapper.find('.route-access-card').exists()).toBe(false);
  });

  it('can be created too when the one near the track is not the right one', async () => {
    const wrapper = await open();
    await wrapper.find('.other-access').trigger('click');
    await wrapper.find('.others .create-access').trigger('click');
    await vi.waitFor(() => expect(wrapper.findComponent({ name: 'AccessCreation' }).exists()).toBe(true));
  });
});
