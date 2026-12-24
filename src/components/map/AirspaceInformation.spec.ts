import { shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import AirspaceInformation from './AirspaceInformation.vue';

import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';

const mountWith = (count: number) =>
  shallowMount(AirspaceInformation, {
    props: { airspaces: Array.from({ length: count }, (_, i) => ({ openaip_id: `a${i}`, type: 4 })) as never },
    global: {
      renderStubDefaultSlot: true,
      config: { globalProperties: { $gettext: fakeGettext, $ngettext: fakeNgettext } as never },
    },
  });

describe('AirspaceInformation', () => {
  it('counts the airspaces it does not show', () => {
    expect(mountWith(4).find('.airspace-more').exists()).toBe(false);
    expect(mountWith(5).find('.airspace-more').text()).toBe('+ 1 more airspace here');
    expect(mountWith(6).find('.airspace-more').text()).toBe('+ 2 more airspaces here');
  });
});
