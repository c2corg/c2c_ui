import { mount, RouterLinkStub } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import SnowLinksBar from './SnowLinksBar.vue';

import { fakeGettext } from '@/js/gettext-test-utils';

describe('SnowLinksBar', () => {
  it('leads to the snow stations, to the conditions and to the avalanche bulletins on the map', () => {
    const wrapper = mount(SnowLinksBar, {
      global: {
        stubs: { RouterLink: RouterLinkStub, FaIcon: true },
        config: {
          globalProperties: {
            $gettext: fakeGettext,
            $filters: { uppercaseFirstLetter: (text: string) => text },
          } as never,
        },
      },
    });

    expect(wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'))).toEqual([
      { name: 'snow-stations' },
      { name: 'conditions' },
      { name: 'yeti', query: { overlays: 'bulletins,data-avalanche' } },
    ]);
  });
});
