import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import FeedWidget from './FeedWidget.vue';

import ScrollTopButton from '@/components/generics/ScrollTopButton.vue';
import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';

const mountFeed = async (answer: Promise<unknown>) => {
  // the first page, then nothing more (the next page is asked at once: the list does not fill the test's empty page)
  vi.spyOn(c2c.feed, 'getDefaultFeed')
    .mockReturnValueOnce(new ApiData(answer as never) as never)
    .mockReturnValue(new ApiData(Promise.resolve({ data: { feed: [] } }) as never) as never);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', name: 'home', component: { render: () => null } }],
  });
  await router.push('/');
  return mount(FeedWidget, {
    props: { type: 'default' },
    global: {
      plugins: [router],
      stubs: { FeedCard: { template: '<div class="feed-card stub" />' } },
      config: {
        globalProperties: { $gettext: (text: string) => text, $language: { current: 'fr' }, $user: { id: 1 } } as never,
      },
    },
  });
};

describe('FeedWidget', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows grey cards while the first page loads, then the cards', async () => {
    let answer!: (value: unknown) => void;
    const wrapper = await mountFeed(new Promise((resolve) => (answer = resolve)));
    await flushPromises();
    expect(wrapper.findAll('.skeleton-card')).toHaveLength(2);

    answer({ data: { feed: [{ id: 1, document: { type: 'o' }, image1: null }], pagination_token: 'next' } });
    await flushPromises();
    expect(wrapper.findAll('.skeleton-card')).toHaveLength(0);
    expect(wrapper.findAll('.feed-card.stub')).toHaveLength(1);
  });

  it('has the button back to the top, over its columns', async () => {
    const wrapper = await mountFeed(Promise.resolve({ data: { feed: [] } }));
    await flushPromises();
    expect(wrapper.findComponent(ScrollTopButton).props('over')).toBe(wrapper.element);
  });

  it('drops the answer of the former type when the type changes while it loads', async () => {
    let answer!: (value: unknown) => void;
    const wrapper = await mountFeed(new Promise((resolve) => (answer = resolve)));
    const personal = vi
      .spyOn(c2c.feed, 'getPersonalFeed')
      .mockReturnValueOnce(
        new ApiData(
          Promise.resolve({ data: { feed: [{ id: 2, document: { type: 'r' }, image1: null }] } }) as never
        ) as never
      )
      .mockReturnValue(new ApiData(Promise.resolve({ data: { feed: [] } }) as never) as never);
    await flushPromises();

    // the personal feed, read from the account while the default one loads
    await wrapper.setProps({ type: 'personal' });
    answer({
      data: {
        feed: [
          { id: 1, document: { type: 'o' }, image1: null },
          { id: 3, document: { type: 'o' }, image1: null },
        ],
      },
    });
    await flushPromises();

    expect(personal).toHaveBeenCalled();
    expect(wrapper.findAll('.feed-card.stub')).toHaveLength(1);
  });

  describe('left, then mounted again', () => {
    const page = (id: number, token: string) =>
      new ApiData(
        Promise.resolve({
          data: { feed: [{ id, document: { type: 'o' }, image1: null }], pagination_token: token },
        }) as never
      ) as never;
    // a page that never comes: the feed stays as it is
    const pending = () => new ApiData(new Promise(() => {}) as never) as never;

    const mountOn = async (
      path = '/',
      { type = 'default', user = { id: 1 }, language = reactive({ current: 'fr' }) } = {}
    ) => {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:id?', name: 'home', component: { render: () => null } }],
      });
      await router.push(path);
      const wrapper = mount(FeedWidget, {
        props: { type },
        global: {
          plugins: [router],
          stubs: { FeedCard: { props: ['item'], template: '<div class="feed-card stub">{{ item.id }}</div>' } },
          config: { globalProperties: { $gettext: (text: string) => text, $language: language, $user: user } as never },
        },
      });
      await flushPromises();
      return wrapper;
    };
    const cards = (wrapper: Awaited<ReturnType<typeof mountOn>>) =>
      wrapper.findAll('.feed-card.stub').map((card) => card.text());

    // two pages loaded, a third one on its way
    const leaveFeed = async () => {
      window.history.replaceState({ position: 3 }, '');
      const getFeed = vi
        .spyOn(c2c.feed, 'getDefaultFeed')
        .mockReturnValueOnce(page(1, 'a'))
        .mockReturnValueOnce(page(2, 'b'))
        .mockImplementation(pending);
      const wrapper = await mountOn();
      expect(cards(wrapper)).toEqual(['1', '2']);
      const { state } = window.history;
      // the next page
      window.history.replaceState({ position: 4 }, '');
      wrapper.unmount();
      getFeed.mockClear();
      return { getFeed, state };
    };

    it('shows the cards it had at once on the same history entry, and goes on from there', async () => {
      const { getFeed, state } = await leaveFeed();
      expect(state.position).toBe(3);

      // back
      window.history.replaceState(state, '');
      const wrapper = await mountOn();
      expect(cards(wrapper)).toEqual(['1', '2']);
      expect(getFeed).toHaveBeenCalledTimes(1);
      expect(getFeed.mock.calls[0][0]).toMatchObject({ token: 'b' });
    });

    it('puts the feed back where it was just before the page was left', async () => {
      window.history.replaceState({ position: 3 }, '');
      vi.spyOn(c2c.feed, 'getDefaultFeed').mockReturnValueOnce(page(1, 'a')).mockImplementation(pending);
      vi.stubGlobal('CSS', { supports: () => true });
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');

      const wrapper = await mountOn();
      const { state } = window.history;
      rect.mockReturnValue({ top: -1000 } as DOMRect);
      // the page being left: no router view here to unmount the feed, the navigation stops after its guards
      wrapper.vm.$router.beforeResolve(() => false);
      await wrapper.vm.$router.push('/12');
      // the top of the page has changed for the next one
      rect.mockReturnValue({ top: -900 } as DOMRect);
      window.history.replaceState({ position: 4 }, '');
      wrapper.unmount();

      window.history.replaceState(state, '');
      rect.mockReturnValue({ top: -700 } as DOMRect);
      await mountOn();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(scrollBy).toHaveBeenCalledWith({ top: 300, behavior: 'instant' });
      vi.unstubAllGlobals();
    });

    it('starts over on a new history entry', async () => {
      const { getFeed } = await leaveFeed();
      const wrapper = await mountOn();
      expect(cards(wrapper)).toEqual([]);
      expect(getFeed.mock.calls[0][0]).toMatchObject({ token: undefined });
    });

    it('starts over for another feed on the same entry', async () => {
      const { getFeed, state } = await leaveFeed();
      window.history.replaceState(state, '');
      const wrapper = await mountOn('/12');
      expect(cards(wrapper)).toEqual([]);
      expect(getFeed.mock.calls[0][0]).toMatchObject({ token: undefined });
    });

    it('starts over when it was hidden without leaving the page', async () => {
      window.history.replaceState({ position: 3 }, '');
      vi.spyOn(c2c.feed, 'getDefaultFeed').mockReturnValueOnce(page(1, 'a')).mockImplementation(pending);
      const wrapper = await mountOn();
      expect(cards(wrapper)).toEqual(['1']);
      wrapper.unmount();
      expect(cards(await mountOn())).toEqual([]);
    });

    it('keeps the feed of each entry when it stays mounted from one to the other', async () => {
      window.history.replaceState({ position: 3 }, '');
      const end = () => new ApiData(Promise.resolve({ data: { feed: [] } }) as never) as never;
      let first = true;
      vi.spyOn(c2c.feed, 'getDefaultFeed').mockImplementation((params) => {
        const { token } = params as { token?: string };
        if (first) {
          return token ? (token === 'a' ? page(2, 'b') : end()) : page(1, 'a');
        }
        return token ? end() : page(3, 'c');
      });
      const wrapper = await mountOn();
      const { state } = window.history;
      expect(cards(wrapper)).toEqual(['1', '2']);

      window.history.replaceState({ position: 4 }, '');
      first = false;
      await wrapper.vm.$router.push('/?a=1');
      await flushPromises();
      expect(cards(wrapper)).toEqual(['3']);

      window.history.replaceState(state, '');
      await wrapper.vm.$router.push('/');
      await flushPromises();
      expect(cards(wrapper)).toEqual(['1', '2']);
    });

    it('starts over for another account on the personal feed', async () => {
      window.history.replaceState({ position: 3 }, '');
      vi.spyOn(c2c.feed, 'getPersonalFeed').mockReturnValueOnce(page(1, 'a')).mockImplementation(pending);
      const wrapper = await mountOn('/', { type: 'personal' });
      const { state } = window.history;
      expect(cards(wrapper)).toEqual(['1']);
      window.history.replaceState({ position: 4 }, '');
      wrapper.unmount();
      window.history.replaceState(state, '');
      expect(cards(await mountOn('/', { type: 'personal', user: { id: 2 } }))).toEqual([]);
    });

    it('is loaded again in the new language', async () => {
      window.history.replaceState({ position: 3 }, '');
      const getFeed = vi
        .spyOn(c2c.feed, 'getDefaultFeed')
        .mockReturnValueOnce(page(1, 'a'))
        .mockReturnValueOnce(new ApiData(Promise.resolve({ data: { feed: [] } }) as never) as never)
        .mockImplementation(pending);
      const language = reactive({ current: 'fr' });
      const wrapper = await mountOn('/', { language });
      expect(cards(wrapper)).toEqual(['1']);
      language.current = 'de';
      await flushPromises();
      expect(cards(wrapper)).toEqual([]);
      expect(getFeed.mock.lastCall![0]).toMatchObject({ pl: 'de', token: undefined });
    });
  });
});
