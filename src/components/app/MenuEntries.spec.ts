import { mount, RouterLinkStub } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import MenuEntries from './MenuEntries.vue';

describe('MenuEntries', () => {
  it('shows the detail of an entry after its label, only when it has one', () => {
    const wrapper = mount(MenuEntries, {
      props: {
        items: [
          { key: 'serac', label: 'SERAC', detail: 'Accident database', to: '/serac', match: ['serac'], icon: 'flag' },
          { key: 'yeti', label: 'Yeti', to: '/yeti', match: ['yeti'], icon: 'map' },
        ],
      },
      global: {
        stubs: { RouterLink: RouterLinkStub, FaIcon: true },
        mocks: { $route: { name: 'home' }, $gettext: (text: string) => text },
      },
    });

    const [serac, yeti] = wrapper.findAll('.menu-item');
    // a space between them: read out as two words
    expect(serac.find('.menu-item-text').text()).toMatch(/^SERAC\s+Accident database$/);
    expect(serac.classes()).toContain('has-detail');
    expect(yeti.text()).toBe('Yeti');
    expect(yeti.classes()).not.toContain('has-detail');
  });
});
