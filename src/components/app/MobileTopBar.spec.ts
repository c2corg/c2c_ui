import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import MobileTopBar from './MobileTopBar.vue';

import JoinUsLink from '@/components/generics/links/JoinUsLink.vue';
import DocumentTypeSwitch from '@/views/documents/utils/DocumentTypeSwitch.vue';

const page = { render: () => h('div') };

const mountBar = async (
  user: { isLogged: boolean; userName: string | null; forumUsername: string | null },
  path = '/home'
) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      ...['home', 'me', 'conditions', 'metaskirando', 'outings', 'routes'].map((name) => ({
        path: `/${name}`,
        name,
        component: page,
      })),
      { path: '/articles/:id', name: 'article', component: page },
    ],
  });
  await router.push(path);
  const wrapper = mount(MobileTopBar, {
    global: {
      plugins: [router],
      // global in the app
      components: { JoinUsLink },
      stubs: {
        FaIcon: true,
        LogoCtc: true,
        InputDocument: true,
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
          $dateUtils: { toLocalizedString: () => '2026' },
        } as never,
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('MobileTopBar', () => {
  const visitor = { isLogged: false, userName: null, forumUsername: null };

  it.each([
    ['/conditions', 'Conditions'],
    ['/metaskirando', 'Metaskirando'],
  ])('names the page %s', async (path, title) => {
    const wrapper = await mountBar(visitor, path);

    expect(wrapper.find('.top-bar-title').text()).toBe(title);
  });

  it('switches between the lists by the title of a list, not of another page', async () => {
    const title = async (path: string) => (await mountBar(visitor, path)).findComponent(DocumentTypeSwitch);

    expect((await title('/outings')).exists()).toBe(true);
    expect((await title('/conditions')).exists()).toBe(false);
  });

  it('makes a link of the whole "Join us" button', async () => {
    const wrapper = await mountBar(visitor);

    expect(wrapper.find('a.top-bar-btn.join-btn').attributes('href')).toContain('helloasso.com');
  });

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
