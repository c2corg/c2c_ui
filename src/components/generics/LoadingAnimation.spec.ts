import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import LoadingAnimation from './LoadingAnimation.vue';

const mountWith = (props: { small?: boolean; label?: string }) =>
  mount(LoadingAnimation, {
    props,
    global: { config: { globalProperties: { $gettext: (text: string) => text } as never } },
  });

describe('LoadingAnimation', () => {
  it('tells the screen readers that something is loading, even without a visible text', () => {
    const wrapper = mountWith({ small: true });

    expect(wrapper.attributes('role')).toBe('status');
    expect(wrapper.text()).toBe('Loading...');
    // hidden by the style, unless the user asked for less motion
    expect(wrapper.find('span').classes()).toContain('is-default-label');
    expect(wrapper.find('svg').attributes('aria-hidden')).toBe('true');
  });

  it('always shows a label of its own', () => {
    const wrapper = mountWith({ small: true, label: 'Loading the outings' });

    expect(wrapper.text()).toBe('Loading the outings');
    expect(wrapper.find('span').classes()).not.toContain('is-default-label');
  });
});
