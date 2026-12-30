// The photo of the route asked to the author of a new outing: when, among which photos, and what the answers do
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

import RoutePhotoCard from './RoutePhotoCard.vue';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import { ApiData } from '@/js/apis/BaseApi';
import type { Outing } from '@/js/apis/c2c/schemas';
import { fakeGettext } from '@/js/gettext-test-utils';
import documentUtils from '@/js/vue-plugins/document-utils';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const api = vi.hoisted(() => ({
  route: { get: vi.fn() },
  image: { get: vi.fn(), save: vi.fn() },
  association: { create: vi.fn() },
  userProfile: { updateUiPreferences: vi.fn(), uiPreferences: vi.fn() },
  getApiLang: (lang: string) => lang,
}));
vi.mock('@/js/apis/c2c', () => ({ default: api }));

const user = vi.hoisted(() => ({ id: 7 as number | null, isLogged: true, onAccountPreferences: () => undefined }));
vi.mock('@/stores/user', () => ({ useUserStore: () => user }));

const answer = (data: unknown) => new ApiData(Promise.resolve({ data } as never));
const refusal = (error: unknown) => new ApiData(Promise.reject(error));

const listed = (document_id: number, image_type = 'personal', title = '') => ({
  document_id,
  image_type,
  filename: document_id + '.jpg',
  locales: [{ lang: 'fr', title }],
});

const outing = (extra: object = {}, images: object[] = [listed(31), listed(32, 'personal', 'The ridge')]) =>
  reactive({
    document_id: 12,
    type: 'o',
    author: { user_id: 7, name: 'Me', created_at: '2026-12-28T18:00:00+00:00' },
    associations: { routes: [{ document_id: 1 }], users: [{ document_id: 7 }], images },
    ...extra,
  }) as unknown as Outing;

const route = (images: object[] = []) => ({
  document_id: 1,
  type: 'r',
  locales: [{ lang: 'fr', title: 'Normal route' }],
  associations: { images },
});

const open = async (document = outing()) => {
  const wrapper = mount(RoutePhotoCard, {
    props: { outing: document },
    global: {
      plugins: [documentUtils],
      components: { TranslatedParts },
      stubs: {
        FaIcon: true,
        RouterLink: RouterLinkStub,
        Thumbnail: { name: 'Thumbnail', props: ['img', 'alt'], template: '<img :alt="alt" />' },
      },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $filters: { uppercaseFirstLetter: (text: string) => text[0].toUpperCase() + text.slice(1) },
          $user: { lang: 'fr' },
          $language: { current: 'fr' },
        } as never,
      },
    },
  });
  await flushPromises();
  return wrapper;
};
type Wrapper = Awaited<ReturnType<typeof open>>;
const isShown = (wrapper: Wrapper) => wrapper.find('.route-photo-card').exists();
const isAsked = async (document?: Outing) => isShown(await open(document));
const choose = (wrapper: Wrapper, index = 0) => wrapper.findAll('.photo input')[index].setValue();
const keepLicence = (wrapper: Wrapper) => wrapper.find('.licences input[value=personal]').setValue();
const add = async (wrapper: Wrapper) => {
  await wrapper.find('.add').trigger('click');
  await flushPromises();
};
const photoAsked = () => useSyncedPreferencesStore().get('route_question.photo_asked');

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T20:00:00Z'), toFake: ['Date'] });
  window.localStorage.clear();
  setActivePinia(createPinia());
  vi.clearAllMocks();
  user.id = 7;
  api.userProfile.updateUiPreferences.mockImplementation(() => refusal(new Error('no network')));
  api.userProfile.uiPreferences.mockImplementation(() => refusal(new Error('no network')));
  api.route.get.mockImplementation(() => answer(route()));
  api.association.create.mockImplementation(() => answer({}));
  api.image.save.mockImplementation(() => answer({}));
  api.image.get.mockImplementation((id: number) =>
    answer({ ...listed(id), version: 3, creator: { user_id: 7 }, associations: { outings: [{ document_id: 12 }] } })
  );
});
afterEach(() => vi.useRealTimers());

describe('the question on the photo of the route', () => {
  it('asks which photo to add, says which ones are useful, and chooses none', async () => {
    const wrapper = await open();

    expect(wrapper.find('.question').text()).toContain('“Normal route” has no photo yet.');
    expect(wrapper.find('.advice').text()).toContain('without people');
    expect(wrapper.findAll('.photo img').map((img) => img.attributes('alt'))).toEqual(['Photo 1', 'The ridge']);
    expect(wrapper.find('.photo input:checked').exists()).toBe(false);
    expect(wrapper.find('.add').attributes('disabled')).toBeDefined();
    expect(photoAsked()).toEqual([[1, 12]]);
  });

  it('asks once photos are added to the outing', async () => {
    const document = outing({}, []);
    const wrapper = await open(document);
    expect(isShown(wrapper)).toBe(false);
    expect(api.route.get).not.toHaveBeenCalled();

    document.associations!.images!.push(listed(31) as never);
    await flushPromises();
    expect(isShown(wrapper)).toBe(true);
  });

  it('proposes only the photos of the author when the outing has several participants', async () => {
    const creators: Record<number, number> = { 31: 8, 32: 7, 33: 8, 34: 7 };
    api.image.get.mockImplementation((id: number) =>
      id === 34 ? refusal(new Error('down')) : answer({ ...listed(id), creator: { user_id: creators[id] } })
    );
    const users = [{ document_id: 7 }, { document_id: 8 }];
    const of = (ids: number[]) =>
      outing({ associations: { routes: [{ document_id: 1 }], users, images: ids.map((id) => listed(id)) } });
    const chooses = (wrapper: Wrapper) =>
      wrapper.findAll<HTMLInputElement>('.photo input').map((input) => Number(input.element.value));

    const document = of([31, 32, 33, 34]);
    const wrapper = await open(document);
    expect(chooses(wrapper)).toEqual([32]);

    // one more, uploaded since: only this one is read
    creators[35] = 7;
    document.associations!.images!.push(listed(35) as never);
    await flushPromises();
    expect(chooses(wrapper)).toEqual([32, 35]);
    expect(api.image.get).toHaveBeenCalledTimes(5);
  });

  it('does not ask, nor remember it, when no photo is of the author', async () => {
    api.image.get.mockImplementation((id: number) => answer({ ...listed(id), creator: { user_id: 8 } }));
    const associations = { routes: [{ document_id: 1 }], users: [{ document_id: 7 }, { document_id: 8 }] };
    expect(await isAsked(outing({ associations: { ...associations, images: [listed(31)] } }))).toBe(false);
    expect(photoAsked()).toBeUndefined();
  });

  it('proposes, and reads, the first 20 photos at most', async () => {
    const images = Array.from({ length: 25 }, (_, i) => listed(100 + i));
    expect((await open(outing({}, images))).findAll('.photo')).toHaveLength(20);
    expect(api.image.get).not.toHaveBeenCalled();

    const users = [{ document_id: 7 }, { document_id: 8 }];
    const wrapper = await open(outing({ associations: { routes: [{ document_id: 1 }], users, images } }));
    expect(wrapper.findAll('.photo')).toHaveLength(20);
    expect(api.image.get).toHaveBeenCalledTimes(20);
  });

  it('reads the photos when a participant is added, or that are collaborative: maybe of someone else', async () => {
    const document = outing({}, [listed(31), listed(32, 'collaborative')]);
    api.image.get.mockImplementation((id: number) =>
      answer({ ...listed(id), creator: { user_id: id === 32 ? 8 : 7 } })
    );
    const wrapper = await open(document);
    expect(api.image.get).toHaveBeenCalledExactlyOnceWith(32);
    expect(wrapper.findAll('.photo')).toHaveLength(1);

    document.associations!.users!.push({ document_id: 8 } as never);
    await flushPromises();
    expect(api.image.get).toHaveBeenLastCalledWith(31);
    expect(wrapper.findAll('.photo')).toHaveLength(1);
  });

  it('reads four photos at a time, also when others are added meanwhile', async () => {
    const waiting: (() => void)[] = [];
    api.image.get.mockImplementation(
      (id: number) =>
        new ApiData(
          new Promise((resolve) =>
            waiting.push(() => resolve({ data: { ...listed(id), creator: { user_id: 7 } } }))
          ) as never
        )
    );
    const users = [{ document_id: 7 }, { document_id: 8 }];
    const images = [31, 32, 33, 34, 35].map((id) => listed(id));
    const document = outing({ associations: { routes: [{ document_id: 1 }], users, images } });
    const wrapper = await open(document);
    document.associations!.images!.push(listed(36) as never);
    await flushPromises();
    expect(waiting).toHaveLength(4);

    while (waiting.length) {
      waiting.shift()!();
      await flushPromises();
    }
    expect(api.image.get).toHaveBeenCalledTimes(6);
    expect(wrapper.findAll('.photo')).toHaveLength(6);
  });

  it('closes when the route of the outing changes, and adds no photo to the former one', async () => {
    const document = outing();
    const wrapper = await open(document);
    await choose(wrapper);
    let read!: (value: unknown) => void;
    api.image.get.mockReturnValue(new ApiData(new Promise((resolve) => (read = resolve)) as never));
    await add(wrapper);
    document.associations!.routes = [{ document_id: 2 }] as never;
    read({ data: { ...listed(31), creator: { user_id: 7 } } });
    await flushPromises();

    expect(api.association.create).not.toHaveBeenCalled();
    expect(isShown(wrapper)).toBe(false);
  });

  it('tells the page whether it asks, once it knows: the history may be asked else', async () => {
    expect((await open()).emitted('asked')).toEqual([[null], [true]]);
    // asked before, on this outing
    expect((await open()).emitted('asked')).toEqual([[true]]);
    expect((await open(outing({ document_id: 13 }, []))).emitted('asked')).toEqual([[false]]);

    setActivePinia(createPinia());
    window.localStorage.clear();
    api.route.get.mockReturnValueOnce(answer(route([listed(40)])));
    expect((await open()).emitted('asked')).toEqual([[null], [false]]);
    // the photos are read before it is known
    api.image.get.mockImplementation((id: number) => answer({ ...listed(id), creator: { user_id: 8 } }));
    const users = [{ document_id: 7 }, { document_id: 8 }];
    const document = outing({ associations: { routes: [{ document_id: 1 }], users, images: [listed(31)] } });
    expect((await open(document)).emitted('asked')).toEqual([[null], [false]]);
  });

  it('reads no photo when the author is alone', async () => {
    expect(await isAsked()).toBe(true);
    expect(api.image.get).not.toHaveBeenCalled();
  });

  it.each([
    ['of someone else', { author: { user_id: 8, name: 'Other', created_at: '2026-12-28T18:00:00Z' } }],
    ['created days ago', { author: { user_id: 7, name: 'Me', created_at: '2026-12-26T18:00:00Z' } }],
    ['of several routes', { associations: { routes: [{ document_id: 1 }, { document_id: 2 }], images: [listed(31)] } }],
    [
      'with copyrighted photos only',
      { associations: { routes: [{ document_id: 1 }], images: [listed(31, 'copyright')] } },
    ],
  ])('does not ask, nor call the API, on an outing %s', async (_, extra) => {
    expect(await isAsked(outing(extra))).toBe(false);
    expect(api.route.get).not.toHaveBeenCalled();
  });

  it('does not ask when the route has a photo, or was merged', async () => {
    api.route.get.mockReturnValueOnce(answer(route([listed(40)])));
    expect(await isAsked()).toBe(false);
    api.route.get.mockReturnValueOnce(answer({ redirects_to: 2 }));
    expect(await isAsked()).toBe(false);
    expect(photoAsked()).toBeUndefined();
  });

  it.each([12, -12])('does not ask on an outing where the access was asked, answered or not: %i', async (on) => {
    useSyncedPreferencesStore().set('route_question.asked', [[1, on]]);
    expect(await isAsked()).toBe(false);
  });

  it('asks on another outing than the one where the access was asked, once per route', async () => {
    useSyncedPreferencesStore().set('route_question.asked', [[1, -11]]);
    expect(await isAsked()).toBe(true);
    expect(await isAsked()).toBe(true);
    expect(await isAsked(outing({ document_id: 13 }))).toBe(false);
  });

  it('shares the pause of "Not now" and the refusal with the question on the access', async () => {
    useSyncedPreferencesStore().set('route_question.not_now', '2026-12-25T20:00:00Z');
    expect(await isAsked()).toBe(false);
    useSyncedPreferencesStore().set('route_question.not_now', '2026-12-20T20:00:00Z');
    expect(await isAsked()).toBe(true);
    useSyncedPreferencesStore().set('route_question.off', true);
    expect(await isAsked()).toBe(false);
  });
});

describe('the answers', () => {
  it('adds the photo under the licence of the route by default, its associations left as they are', async () => {
    const document = outing();
    const wrapper = await open(document);
    await choose(wrapper, 1);
    expect(wrapper.find<HTMLInputElement>('.licences input:checked').element.value).toBe('collaborative');
    await add(wrapper);

    expect(api.association.create).toHaveBeenCalledExactlyOnceWith(
      { document_id: 1, type: 'r' },
      { document_id: 32, type: 'i' }
    );
    const [saved] = api.image.save.mock.lastCall!;
    expect(saved).toMatchObject({ document_id: 32, version: 3, image_type: 'collaborative' });
    expect(saved).not.toHaveProperty('associations');
    expect(document.associations!.images![1]).toMatchObject({ image_type: 'collaborative' });
    expect(wrapper.text()).toContain('Photo added');
    expect(photoAsked()).toEqual([[1, -12]]);
  });

  it('keeps the licence of the photo when asked to', async () => {
    const wrapper = await open();
    await choose(wrapper);
    await keepLicence(wrapper);
    await add(wrapper);

    expect(api.association.create).toHaveBeenCalledOnce();
    expect(api.image.save).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Photo added');
  });

  it('asks no licence for a photo that has the one of the route', async () => {
    api.image.get.mockReturnValue(answer({ ...listed(31, 'collaborative'), creator: { user_id: 7 } }));
    const wrapper = await open(outing({}, [listed(31, 'collaborative')]));
    await choose(wrapper);
    expect(wrapper.find('.licences').exists()).toBe(false);
    await add(wrapper);
    expect(api.image.save).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Photo added');
  });

  it('adds no photo of someone else, and takes it out of the choice', async () => {
    api.image.get.mockReturnValue(answer({ ...listed(31), creator: { user_id: 8 } }));
    const wrapper = await open();
    await choose(wrapper);
    await add(wrapper);

    expect(api.association.create).not.toHaveBeenCalled();
    expect(api.image.save).not.toHaveBeenCalled();
    expect(wrapper.find('[role=alert]').text()).toContain('Someone else added this photo');
    expect(wrapper.findAll('.photo')).toHaveLength(1);
  });

  it('changes no licence when the photo cannot be added', async () => {
    api.association.create.mockImplementation(() => refusal(new Error('down')));
    const wrapper = await open();
    await choose(wrapper);
    await add(wrapper);

    expect(api.image.save).not.toHaveBeenCalled();
    expect(wrapper.find('[role=alert]').text()).toContain('could not be added');
    expect(wrapper.find('.add').attributes('disabled')).toBeUndefined();
  });

  it('tries the licence again, not the photo, when only the licence failed', async () => {
    api.image.save.mockImplementationOnce(() => refusal(new Error('down')));
    const wrapper = await open();
    await choose(wrapper);
    await add(wrapper);
    expect(wrapper.find('[role=alert]').text()).toContain('its licence could not be changed');
    // no second photo
    expect(wrapper.findAll('.photo input').every((input) => input.attributes('disabled') !== undefined)).toBe(true);

    await add(wrapper);
    expect(api.association.create).toHaveBeenCalledOnce();
    expect(api.image.save).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('Photo added');
  });

  it('tries the licence again when the photo left the outing meanwhile', async () => {
    api.image.save.mockImplementationOnce(() => refusal(new Error('down')));
    const document = outing();
    const wrapper = await open(document);
    await choose(wrapper);
    await add(wrapper);
    document.associations!.images!.shift();
    await flushPromises();
    await add(wrapper);

    expect(api.image.save.mock.lastCall![0]).toMatchObject({ document_id: 31, image_type: 'collaborative' });
    expect(wrapper.text()).toContain('Photo added');
  });

  it('does nothing in the name of who signed in meanwhile', async () => {
    let done!: (value: unknown) => void;
    api.association.create.mockImplementation(() => new ApiData(new Promise((resolve) => (done = resolve)) as never));
    const wrapper = await open();
    await choose(wrapper);
    await add(wrapper);
    user.id = 8;
    done({ data: {} });
    await flushPromises();

    expect(api.image.save).not.toHaveBeenCalled();
    expect(photoAsked()).toEqual([[1, 12]]);
  });

  it('closes when no photo is good, without a pause, and asks about the route on another outing', async () => {
    const wrapper = await open();
    await wrapper.find('.no-good').trigger('click');
    expect(isShown(wrapper)).toBe(false);
    expect(useSyncedPreferencesStore().get('route_question.not_now')).toBeUndefined();

    expect(await isAsked()).toBe(false);
    expect(await isAsked(outing({ document_id: 13 }))).toBe(true);
    expect(await isAsked()).toBe(false);
  });

  it('closes on "Not now", with a pause, and on "Do not ask me again"', async () => {
    const wrapper = await open();
    await wrapper.find('.not-now').trigger('click');
    expect(isShown(wrapper)).toBe(false);
    expect(photoAsked()).toEqual([[1, -12]]);
    expect(useSyncedPreferencesStore().get('route_question.not_now')).toBe('2026-12-28T20:00:00.000Z');

    vi.setSystemTime('2027-01-05T20:00:00Z');
    const later = await open(
      outing({
        document_id: 20,
        author: { user_id: 7, name: 'Me', created_at: '2027-01-05T19:00:00Z' },
        associations: { routes: [{ document_id: 2 }], users: [{ document_id: 7 }], images: [listed(50)] },
      })
    );
    await later.find('.never-again').trigger('click');
    expect(isShown(later)).toBe(false);
    expect(useSyncedPreferencesStore().get('route_question.off')).toBe(true);
  });
});
