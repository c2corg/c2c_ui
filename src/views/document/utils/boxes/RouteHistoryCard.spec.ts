// The history of the route asked to the author of a new outing: when, in which language, and what the answers do
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

import RouteHistoryCard from './RouteHistoryCard.vue';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import { ApiData } from '@/js/apis/BaseApi';
import type { Outing } from '@/js/apis/c2c/schemas';
import { fakeGettext } from '@/js/gettext-test-utils';
import documentUtils from '@/js/vue-plugins/document-utils';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const api = vi.hoisted(() => ({
  route: { get: vi.fn(), save: vi.fn() },
  userProfile: { updateUiPreferences: vi.fn(), uiPreferences: vi.fn() },
  getApiLang: (lang: string) => lang,
}));
vi.mock('@/js/apis/c2c', () => ({ default: api }));

const user = vi.hoisted(() => ({
  id: 7 as number | null,
  isLogged: true,
  isModerator: false,
  onAccountPreferences: () => undefined,
}));
vi.mock('@/stores/user', () => ({ useUserStore: () => user }));

const answer = (data: unknown) => new ApiData(Promise.resolve({ data } as never));
const refusal = (error: unknown) => new ApiData(Promise.reject(error));

const listed = (extra: object = {}) => ({
  document_id: 1,
  activities: ['mountain_climbing'],
  global_rating: 'AD+',
  protected: false,
  ...extra,
});
const outing = (extra: object = {}, route: object = {}) =>
  reactive({
    document_id: 12,
    type: 'o',
    author: { user_id: 7, name: 'Me', created_at: '2026-12-28T18:00:00+00:00' },
    associations: { routes: [listed(route)] },
    ...extra,
  }) as unknown as Outing;

const locale = (lang: string, route_history: string | null = null) => ({
  lang,
  version: 2,
  title: 'Normal route',
  description: 'In ' + lang,
  route_history,
});
const route = (locales = [locale('fr')], extra: object = {}) => ({
  ...listed(),
  type: 'r',
  version: 5,
  main_waypoint_id: 5,
  geometry: { version: 1, geom_detail: 'track' },
  locales,
  associations: { waypoints: [{ document_id: 5, type: 'w' }], images: [{ document_id: 31 }] },
  ...extra,
});

const open = async (document = outing(), lang = 'fr') => {
  const wrapper = mount(RouteHistoryCard, {
    props: { outing: document },
    global: {
      plugins: [documentUtils],
      components: { TranslatedParts },
      stubs: { FaIcon: true, RouterLink: RouterLinkStub },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $user: { lang },
          $language: { current: lang },
        } as never,
      },
    },
  });
  await flushPromises();
  return wrapper;
};
type Wrapper = Awaited<ReturnType<typeof open>>;
const isShown = (wrapper: Wrapper) => wrapper.find('.route-history-card').exists();
const isAsked = async (document?: Outing) => isShown(await open(document));
const add = async (wrapper: Wrapper, text = ' Opened in 1990 by A. Climber ') => {
  await wrapper.find('textarea').setValue(text);
  await wrapper.find('.add').trigger('click');
  await flushPromises();
};
const preference = (key: string) => useSyncedPreferencesStore().get('route_question.' + key);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T20:00:00Z'), toFake: ['Date'] });
  window.localStorage.clear();
  setActivePinia(createPinia());
  vi.clearAllMocks();
  user.id = 7;
  user.isModerator = false;
  api.userProfile.updateUiPreferences.mockImplementation(() => refusal(new Error('no network')));
  api.userProfile.uiPreferences.mockImplementation(() => refusal(new Error('no network')));
  api.route.get.mockImplementation(() => answer(route()));
  api.route.save.mockImplementation(() => answer({}));
});
afterEach(() => vi.useRealTimers());

describe('the question on the history of the route', () => {
  it('asks who opened the route', async () => {
    const wrapper = await open();
    expect(wrapper.find('.question').text()).toContain('Normal route has no history yet.');
    expect(wrapper.find('label').text()).toBe('Route history (fr)');
    expect(wrapper.find('.add').attributes('disabled')).toBeDefined();
    expect(preference('history_asked')).toEqual([[1, 12]]);
  });

  it.each([
    ['easier than AD', { global_rating: 'AD-' }],
    ['without grade', { global_rating: null }],
    ['of ice climbing', { activities: ['ice_climbing'] }],
    ['protected', { protected: true }],
  ])('does not ask, nor call the API, for a route %s', async (_, extra) => {
    expect(await isAsked(outing({}, extra))).toBe(false);
    expect(api.route.get).not.toHaveBeenCalled();
  });

  it.each(['mountain_climbing', 'snow_ice_mixed', 'rock_climbing'])('asks for %s from AD', async (activity) => {
    expect(await isAsked(outing({}, { activities: ['hiking', activity], global_rating: 'AD' }))).toBe(true);
  });

  it('does not ask when the route has a history in any language, or was merged', async () => {
    api.route.get.mockReturnValueOnce(answer(route([locale('fr'), locale('en', 'Opened in 1990')])));
    expect(await isAsked()).toBe(false);
    api.route.get.mockReturnValueOnce(answer({ redirects_to: 2 }));
    expect(await isAsked()).toBe(false);
    expect(preference('history_asked')).toBeUndefined();
  });

  it.each(['asked', 'photo_asked'])('does not ask on an outing with another question: %s', async (key) => {
    useSyncedPreferencesStore().set('route_question.' + key, [[1, -12]]);
    expect(await isAsked()).toBe(false);
  });

  it.each([
    ['it', 'it'],
    ['de', 'fr'],
  ])('is in the language of the user when the route has it, else in one of the route: %s', async (lang, expected) => {
    api.route.get.mockReturnValue(answer(route([locale('it'), locale('fr')])));
    const wrapper = await open(outing(), lang);
    expect(wrapper.find('textarea').attributes('lang')).toBe(expected);
  });

  it('does not write in Basque, frozen, but for a moderator', async () => {
    api.route.get.mockReturnValue(answer(route([locale('eu')])));
    expect(isShown(await open(outing(), 'eu'))).toBe(false);
    user.isModerator = true;
    expect(isShown(await open(outing(), 'eu'))).toBe(true);
  });
});

describe('the answers', () => {
  it('saves only the text, on the route as it is now', async () => {
    api.route.get.mockReturnValueOnce(answer(route([locale('fr'), locale('en')])));
    const wrapper = await open();
    api.route.get.mockReturnValueOnce(answer(route([locale('fr'), locale('en')], { version: 6 })));
    await add(wrapper);

    const [saved] = api.route.save.mock.lastCall!;
    expect(saved).toMatchObject({ document_id: 1, version: 6, main_waypoint_id: 5, global_rating: 'AD+' });
    expect(saved.locales).toEqual([{ ...locale('fr'), route_history: 'Opened in 1990 by A. Climber' }]);
    expect(saved.associations).toEqual({ waypoints: [{ document_id: 5 }] });
    expect(saved).not.toHaveProperty('geometry');
    expect(wrapper.text()).toContain('History added');
    expect(preference('history_asked')).toEqual([[1, -12]]);
  });

  it('does not write over the history of someone else, and keeps the text', async () => {
    const wrapper = await open();
    api.route.get.mockReturnValue(answer(route([locale('fr', 'Written meanwhile')])));
    await add(wrapper, 'Mine');

    expect(api.route.save).not.toHaveBeenCalled();
    expect(wrapper.find('[role=alert]').text()).toContain('Someone else wrote the history');
    expect(wrapper.find<HTMLTextAreaElement>('textarea').element.value).toBe('Mine');
    expect(wrapper.find('.add').attributes('disabled')).toBeDefined();
  });

  it('can be sent again after a failure, not twice when the first one was saved', async () => {
    api.route.save.mockImplementationOnce(() => refusal(new Error('no answer')));
    const wrapper = await open();
    await add(wrapper, 'Mine');
    expect(wrapper.find('[role=alert]').text()).toContain('could not be added');

    api.route.get.mockReturnValue(answer(route([locale('fr', 'Mine')])));
    await add(wrapper, 'Mine');
    expect(api.route.save).toHaveBeenCalledOnce();
    expect(wrapper.text()).toContain('History added');
  });

  it('saves nothing on a route protected meanwhile, nor on a former route of the outing', async () => {
    const document = outing();
    const wrapper = await open(document);
    api.route.get.mockReturnValueOnce(answer(route([locale('fr')], { protected: true })));
    await add(wrapper);
    expect(wrapper.find('[role=alert]').text()).toContain('could not be added');

    document.associations!.routes = [listed({ document_id: 2 })] as never;
    await flushPromises();
    expect(isShown(wrapper)).toBe(false);
    expect(api.route.save).not.toHaveBeenCalled();
  });

  it('saves nothing in the name of who signed in meanwhile', async () => {
    const wrapper = await open();
    let read!: (value: unknown) => void;
    api.route.get.mockReturnValue(new ApiData(new Promise((resolve) => (read = resolve)) as never));
    await add(wrapper);
    user.id = 8;
    read({ data: route() });
    await flushPromises();
    expect(api.route.save).not.toHaveBeenCalled();
  });

  it('keeps a text begun when the questions are turned off on another device', async () => {
    const wrapper = await open();
    await wrapper.find('textarea').setValue('Opened');
    useSyncedPreferencesStore().set('route_question.off', true);
    await flushPromises();
    expect(isShown(wrapper)).toBe(true);
  });

  it('closes on "I do not know", without a pause, and never asks about this route again', async () => {
    const wrapper = await open();
    await wrapper.find('textarea').setValue('Hum');
    await wrapper.find('.do-not-know').trigger('click');
    expect(isShown(wrapper)).toBe(false);
    expect(preference('not_now')).toBeUndefined();
    expect(await isAsked(outing({ document_id: 13 }))).toBe(false);
    expect(await isAsked(outing({ document_id: 14 }, { document_id: 2 }))).toBe(true);
  });

  it('closes on "Not now", with a pause, and on "Do not ask me again"', async () => {
    const wrapper = await open();
    await wrapper.find('.not-now').trigger('click');
    expect(isShown(wrapper)).toBe(false);
    expect(preference('not_now')).toBe('2026-12-28T20:00:00.000Z');

    useSyncedPreferencesStore().set('route_question.not_now', '2026-12-01T20:00:00.000Z');
    const other = await open(outing({ document_id: 15 }, { document_id: 3 }));
    await other.find('.never-again').trigger('click');
    expect(isShown(other)).toBe(false);
    expect(preference('off')).toBe(true);
  });
});
