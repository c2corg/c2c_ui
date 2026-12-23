import { mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, nextTick } from 'vue';

import GdprBanner from './GdprBanner.vue';

import bus from '@/js/event-bus';

const show = vi.fn();

const mountBanner = () =>
  mount(GdprBanner, {
    global: {
      stubs: { RouterLink: RouterLinkStub, GdprModal: { methods: { show }, render: () => h('div') } },
      config: { globalProperties: { $gdpr: { get: () => null, setAll: vi.fn() } } as never },
      directives: { translate: {} },
    },
  });

describe('GdprBanner', () => {
  afterEach(() => {
    show.mockClear();
    bus.all.clear();
  });

  it('opens the modal on show-gdpr (side menu link)', () => {
    mountBanner();

    bus.emit('show-gdpr');

    expect(show).toHaveBeenCalledTimes(1);
  });

  it('links to the article about the GDPR, in a new tab', () => {
    const link = mountBanner().getComponent(RouterLinkStub);

    expect(link.props('to')).toEqual({ name: 'article', params: { id: 369568 } });
    expect(link.attributes('target')).toBe('_blank');
  });

  it('is out of the tab order until it shows', async () => {
    const content = mountBanner().get('.gdpr-content');
    // jsdom has no inert property: Vue writes its value in the attribute
    expect(content.attributes('inert')).toBe('true');

    window.dispatchEvent(new Event('scroll'));
    await nextTick();

    expect(content.classes()).toContain('active');
    expect(content.attributes('inert')).toBe('false');
  });

  it('stops listening once destroyed', () => {
    const first = mountBanner();
    first.unmount();
    mountBanner();

    bus.emit('show-gdpr');

    // with $root.$on, the destroyed banner kept its handler: the modal was asked to open twice
    expect(show).toHaveBeenCalledTimes(1);
  });
});
