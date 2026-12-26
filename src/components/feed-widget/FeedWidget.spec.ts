import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'fr' } } as never },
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
});
