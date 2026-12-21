import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h, nextTick } from 'vue';

import YetiOverlayChip from './YetiOverlayChip.vue';

import { useYetixStore } from '@/components/yeti/yetix';

const mountChip = (overlay: 'bulletins' | 'winterRoutes') =>
  mount(YetiOverlayChip, {
    props: { overlay },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { FaIcon: true, InputSlider: true },
    },
  });

describe('YetiOverlayChip', () => {
  it('shows nothing before the overlay is in the store', () => {
    expect(mountChip('bulletins').find('.overlay-chip').exists()).toBe(false);
  });
  it('shows the chip of its overlay, and runs its action on a click', async () => {
    const Yetix = useYetixStore();
    const action = vi.fn();
    Yetix.addLayerToOverlaysLayersSelector({ title: 'Avalanche bulletins', checked: false, action }, 0);
    const wrapper = mountChip('bulletins');
    expect(wrapper.find('.overlay-chip-title').text()).toBe('Avalanche bulletins');
    expect(wrapper.find('.overlay-chip-glyph svg').exists()).toBe(true);
    await wrapper.find('.overlay-chip').trigger('click');
    expect(action).toHaveBeenCalledOnce();
  });
  it('has what the layer shows behind a gear, once it is on', async () => {
    const Yetix = useYetixStore();
    const contentComponent = { render: () => h('p', 'selected routes') };
    Yetix.addLayerToOverlaysLayersSelector({ title: 'Winter hiking routes', checked: false, contentComponent }, 1);
    const wrapper = mountChip('winterRoutes');
    expect(wrapper.find('.overlay-chip-config').exists()).toBe(false);

    Yetix.overlaysLayersSelector[1].checked = true;
    await nextTick();
    await wrapper.find('.overlay-chip-config').trigger('click');
    expect(wrapper.find('.overlay-chip-settings').text()).toContain('selected routes');
  });
});
