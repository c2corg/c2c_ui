import { shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import HomeBanner from './HomeBanner.vue';
import HomeView from './HomeView.vue';

import { getPreferences } from '@/js/vue-plugins/local-storage';

const mountHome = (isLogged: boolean) =>
  shallowMount(HomeView, {
    global: {
      stubs: { HtmlHeader: true, FaIcon: true, RouterLink: true },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $screen: { isMobile: true },
          $user: { isLogged },
        } as never,
      },
      directives: { translate: {} },
    },
  });

const bannerShown = (wrapper: ReturnType<typeof mountHome>) =>
  (wrapper.findComponent(HomeBanner).element as HTMLElement).style.display !== 'none';

describe('HomeView', () => {
  beforeEach(() => {
    getPreferences('HomeView').clear();
    setActivePinia(createPinia());
  });

  it('first shows the introduction to the visitors, not to the users', () => {
    expect(bannerShown(mountHome(false))).toBe(true);
    expect(bannerShown(mountHome(true))).toBe(false);
  });

  it('remembers the introduction folded', async () => {
    const wrapper = mountHome(false);
    await wrapper.find('.accordion-icon').trigger('click');

    expect(bannerShown(wrapper)).toBe(false);
    expect(bannerShown(mountHome(false))).toBe(false);
  });
});
