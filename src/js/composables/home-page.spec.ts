import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, type Ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { useHomeLogoClick, useIsHomePage } from './home-page';
import { usePullRefresh } from './pull-refresh';

const Page = { render: () => h('div') };

async function homePageAt(path: string, resolved: boolean) {
  const history = createMemoryHistory();
  history.replace(path);
  const router = createRouter({
    history,
    routes: [
      { path: '/', component: Page },
      { path: '/routes/:id', component: Page },
    ],
  });
  if (resolved) {
    await router.push(path);
  }
  let isHomePage: Ref<boolean> | undefined;
  mount(defineComponent({ setup: () => ((isHomePage = useIsHomePage()), () => h('div')) }), {
    global: { plugins: [router] },
  });
  return isHomePage!.value;
}

describe('useIsHomePage', () => {
  it('is true on the home page only', async () => {
    expect(await homePageAt('/', true)).toBe(true);
    expect(await homePageAt('/routes/12', true)).toBe(false);
  });

  // the route view is lazy: before the first navigation is resolved, the route is the start location, '/'
  it('takes the path of the history before the first navigation is resolved', async () => {
    expect(await homePageAt('/routes/12?bbox=1,2,3,4', false)).toBe(false);
    expect(await homePageAt('/', false)).toBe(true);
  });
});

describe('useHomeLogoClick', () => {
  afterEach(() => vi.restoreAllMocks());

  async function logoClickAt(path: string) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'home', component: Page },
        { path: '/routes/:id', component: Page },
      ],
    });
    await router.push(path);
    const feed = vi.fn();
    let onLogoClick: ((event: MouseEvent) => void) | undefined;
    const wrapper = mount(
      defineComponent({
        setup() {
          usePullRefresh(feed);
          onLogoClick = useHomeLogoClick();
          return () => h('div');
        },
      }),
      { global: { plugins: [router] } }
    );
    return { feed, click: (init?: MouseEventInit) => onLogoClick!(new MouseEvent('click', init)), wrapper };
  }

  it('shows the feed again from the top on the home page', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { feed, click, wrapper } = await logoClickAt('/');

    click();
    expect(feed).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    wrapper.unmount();
  });

  // elsewhere the link goes home, and a click opening a new tab leaves the page as it is
  it('does nothing on another page, with a query, or for a new tab', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    for (const path of ['/routes/12', '/?offset=30']) {
      const { feed, click, wrapper } = await logoClickAt(path);
      click();
      expect(feed).not.toHaveBeenCalled();
      wrapper.unmount();
    }
    const { feed, click, wrapper } = await logoClickAt('/');
    click({ ctrlKey: true });
    click({ button: 1 });
    expect(feed).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
