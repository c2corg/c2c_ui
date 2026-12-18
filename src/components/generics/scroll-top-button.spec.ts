// The button back to the top of a long page: shown once the page is scrolled a screen down
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ScrollTopButton from './ScrollTopButton.vue';

import { fakeGettext } from '@/js/gettext-test-utils';

const global = {
  stubs: { FaIcon: true },
  config: { globalProperties: { $gettext: fakeGettext } as never },
};

function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  window.dispatchEvent(new Event('scroll'));
}

describe('ScrollTopButton', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    scrollTo(0);
    vi.unstubAllGlobals();
  });

  it('shows once the page is scrolled a screen down, and goes back to the top', async () => {
    const wrapper = mount(ScrollTopButton, { global });
    expect(wrapper.find('button').exists()).toBe(false);

    scrollTo(500);
    await wrapper.vm.$nextTick();
    expect(wrapper.find('button').exists()).toBe(false);

    scrollTo(1200);
    await wrapper.vm.$nextTick();
    const button = wrapper.find('button');
    expect(button.attributes('aria-label')).toBe('Back to the top');

    await button.trigger('click');
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('stops listening once gone', () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    mount(ScrollTopButton, { global }).unmount();
    expect(removed).toHaveBeenCalledWith('scroll', expect.any(Function));
  });
});
