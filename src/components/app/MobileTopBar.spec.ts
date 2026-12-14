import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import MobileTopBar from './MobileTopBar.vue';

const page = { render: () => h('div') };

const mountBar = async (user: { isLogged: boolean; userName: string | null; forumUsername: string | null }) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      ...['home', 'me'].map((name) => ({ path: `/${name}`, name, component: page })),
      { path: '/articles/:id', name: 'article', component: page },
    ],
  });
  await router.push('/home');
  const wrapper = mount(MobileTopBar, {
    global: {
      plugins: [router],
      stubs: {
        FaIcon: true,
        LogoCtc: true,
        InputDocument: true,
        JoinUsLink: true,
        IconJoinUs: true,
        DropdownButton: true,
        AddLink: true,
        IconDocument: true,
        LoginButton: true,
      },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $user: user,
          $language: { current: 'fr' },
          $documentUtils: {},
        } as never,
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('MobileTopBar', () => {
  it('opens the Me page for visitors, who find the login there', async () => {
    const wrapper = await mountBar({ isLogged: false, userName: null, forumUsername: null });

    const me = wrapper.find('a.top-bar-avatar');
    expect(me.attributes('href')).toBe('/me');
    expect(me.find('img').exists()).toBe(false);
    expect(wrapper.find('login-button-stub').exists()).toBe(false);
  });

  it('opens the Me page with the avatar for logged users', async () => {
    const wrapper = await mountBar({ isLogged: true, userName: 'lionel', forumUsername: 'lionel' });

    const me = wrapper.find('a.top-bar-avatar');
    expect(me.attributes('href')).toBe('/me');
    expect(me.find('img').exists()).toBe(true);
  });
});
