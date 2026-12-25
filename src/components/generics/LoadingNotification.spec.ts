import { shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import LoadingAnimation from './LoadingAnimation.vue';
import LoadingNotification from './LoadingNotification.vue';

import NotFoundView from '@/views/static-views/NotFoundView.vue';

const mountWith = (promise: { data?: unknown; error?: { message?: string; response?: { status?: number } } }) =>
  shallowMount(LoadingNotification, { props: { promise } });

describe('LoadingNotification', () => {
  it('shows the loading animation until the data or an error comes', () => {
    expect(mountWith({}).findComponent(LoadingAnimation).exists()).toBe(true);
  });

  it('shows nothing once the data is there', () => {
    const wrapper = mountWith({ data: {} });

    expect(wrapper.text()).toBe('');
    expect(wrapper.findComponent(LoadingAnimation).exists()).toBe(false);
    expect(wrapper.findComponent(NotFoundView).exists()).toBe(false);
  });

  it('shows the not-found page on a 404', () => {
    const notFound = mountWith({ error: { response: { status: 404 } } }).findComponent(NotFoundView);

    expect(notFound.exists()).toBe(true);
    expect(notFound.props('deleted')).toBe(false);
  });

  it('shows the deleted document page on a 410', () => {
    const notFound = mountWith({ error: { response: { status: 410 } } }).findComponent(NotFoundView);

    expect(notFound.exists()).toBe(true);
    expect(notFound.props('deleted')).toBe(true);
  });

  it('shows the message of any other error', () => {
    const wrapper = mountWith({ error: { message: 'Network Error', response: { status: 500 } } });

    expect(wrapper.findComponent(NotFoundView).exists()).toBe(false);
    expect(wrapper.text()).toContain('Network Error');
  });
});
