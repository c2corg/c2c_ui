// The home page: the button back to the top goes with the activity feed, which has no end
import { shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import HomeView from './HomeView.vue';

import FeedWidget from '@/components/feed-widget/FeedWidget.vue';
import ScrollTopButton from '@/components/generics/ScrollTopButton.vue';
import { fakeGettext } from '@/js/gettext-test-utils';

describe('HomeView', () => {
  beforeEach(() => {
    // the dashboard first, whatever the layout (the phone one starts on the feed)
    localStorage.setItem('HomeView.preferences', JSON.stringify({ feed: false }));
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }));
    setActivePinia(createPinia());
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('has the button back to the top on the activity feed, not on the dashboard', async () => {
    const wrapper = shallowMount(HomeView, {
      global: {
        stubs: { HtmlHeader: true, FaIcon: true, RouterLink: true },
        directives: { translate: {} },
        config: {
          globalProperties: {
            $gettext: fakeGettext,
            $user: { isLogged: false },
            $screen: { isMobile: false },
          } as never,
        },
      },
    });
    expect(wrapper.findComponent(FeedWidget).exists()).toBe(false);
    expect(wrapper.findComponent(ScrollTopButton).exists()).toBe(false);

    await wrapper.find('#c2c-mode').setValue(true);
    expect(wrapper.findComponent(FeedWidget).exists()).toBe(true);
    expect(wrapper.findComponent(ScrollTopButton).exists()).toBe(true);
  });
});
