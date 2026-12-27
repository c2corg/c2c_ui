// The button back to the top of a long page: shown once the page is scrolled a screen down
import { flushPromises, mount } from '@vue/test-utils';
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

  it('moves up over the More button of a list when it comes under it', async () => {
    const rect = (top: number, height: number, left = 380, width = 40) =>
      ({ top, bottom: top + height, left, right: left + width, height, width }) as DOMRect;
    const more = document.createElement('button');
    more.setAttribute('data-scroll-top-avoid', '');
    document.body.appendChild(more);
    const wrapper = mount(ScrollTopButton, { global, attachTo: document.body });
    scrollTo(1200);
    await flushPromises();
    const button = wrapper.find('button');
    // the arrow at 700-744 (with no lift), the More button lower down: nothing to avoid
    vi.spyOn(button.element, 'getBoundingClientRect').mockImplementation(() => {
      const lift = parseFloat(button.attributes('style')?.match(/(-?[\d.]+)px/)?.[1] ?? '0');
      return rect(700 - lift, 44);
    });
    vi.spyOn(more, 'getBoundingClientRect').mockReturnValue(rect(900, 40, 360, 80));
    scrollTo(1210);
    await flushPromises();
    expect(button.attributes('style')).toContain('--scroll-top-lift: 0px');

    // the More button under it: up over it, with a gap
    vi.spyOn(more, 'getBoundingClientRect').mockReturnValue(rect(720, 40, 360, 80));
    scrollTo(1220);
    await flushPromises();
    expect(button.attributes('style')).toContain('--scroll-top-lift: 32px');
    // still lifted while it stays there
    scrollTo(1221);
    await flushPromises();
    expect(button.attributes('style')).toContain('--scroll-top-lift: 32px');

    // aside (a narrow screen keeps it centred, but not another layout): no lift
    vi.spyOn(more, 'getBoundingClientRect').mockReturnValue(rect(720, 40, 0, 80));
    scrollTo(1230);
    await flushPromises();
    expect(button.attributes('style')).toContain('--scroll-top-lift: 0px');

    wrapper.unmount();
    more.remove();
  });

  it('is in the middle of the element it is given, and follows it', async () => {
    const list = document.createElement('div');
    const place = vi.spyOn(list, 'getBoundingClientRect');
    place.mockReturnValue({ left: 200, width: 600 } as DOMRect);
    const wrapper = mount(ScrollTopButton, { global, props: { over: null as HTMLElement | null } });
    scrollTo(1200);
    await flushPromises();
    expect(wrapper.find('button').element.style.left).toBe('');

    // the template ref of the parent, set after the button is mounted
    await wrapper.setProps({ over: list });
    await flushPromises();
    expect(wrapper.find('button').element.style.left).toBe('500px');

    place.mockReturnValue({ left: 100, width: 600 } as DOMRect);
    window.dispatchEvent(new Event('resize'));
    await flushPromises();
    expect(wrapper.find('button').element.style.left).toBe('400px');
    wrapper.unmount();
  });

  it('stops listening once gone', () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    mount(ScrollTopButton, { global }).unmount();
    expect(removed).toHaveBeenCalledWith('scroll', expect.any(Function));
  });
});
