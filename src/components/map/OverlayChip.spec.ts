import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import OverlayChip from './OverlayChip.vue';

const mountChip = (props: Record<string, unknown> = {}) =>
  mount(OverlayChip, {
    props: { layer: { title: 'Nivose beacons', glyph: '<svg id="glyph"></svg>' }, ...props },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { FaIcon: true, InputSlider: true },
    },
  });

describe('OverlayChip', () => {
  it('shows its icon and its name, and tells a click', async () => {
    const wrapper = mountChip();
    expect(wrapper.text()).toBe('Nivose beacons');
    expect(wrapper.find('#glyph').exists()).toBe(true);
    await wrapper.trigger('click');
    expect(wrapper.emitted('click')).toHaveLength(1);
  });

  it('is a toggle button for the keyboard and assistive technologies', async () => {
    const wrapper = mountChip({ selected: true });
    expect(wrapper.attributes('role')).toBe('button');
    expect(wrapper.attributes('aria-pressed')).toBe('true');
    await wrapper.trigger('keydown.enter');
    await wrapper.trigger('keydown.space');
    expect(wrapper.emitted('click')).toHaveLength(2);
  });

  it('is greyed out when it does not apply, unless it is shown', async () => {
    const wrapper = mountChip({ outside: true });
    expect(wrapper.classes()).toContain('outside');
    await wrapper.setProps({ selected: true });
    expect(wrapper.classes()).not.toContain('outside');
  });

  it('has a thumbnail or a colour when it has no icon', () => {
    expect(
      mountChip({ layer: { title: 'Sensitive areas', image: 'fauna.jpg' } })
        .find('.overlay-chip-icon')
        .attributes('style')
    ).toContain('fauna.jpg');
    expect(
      mountChip({ layer: { title: 'Routes', color: '#3578b9' } })
        .find('.overlay-chip-icon')
        .attributes('style')
    ).toContain('background-color');
  });

  it('opens the slider of its opacity from the gear, only when it is shown, and forgets it when it is hidden', async () => {
    const wrapper = mountChip({ opacity: 0.5 });
    expect(wrapper.find('.overlay-chip-config').exists()).toBe(false);
    await wrapper.setProps({ selected: true });
    await wrapper.find('.overlay-chip-config').trigger('click');
    expect(wrapper.find('.overlay-chip-settings').exists()).toBe(true);
    expect(wrapper.emitted('click')).toBeUndefined();
    await wrapper.setProps({ selected: false });
    expect(wrapper.find('.overlay-chip-settings').exists()).toBe(false);
  });

  it('has no gear for a layer with no opacity', async () => {
    const wrapper = mountChip({ selected: true });
    expect(wrapper.find('.overlay-chip-config').exists()).toBe(false);
  });

  it('has a gear for what the page puts in its settings slot, shown only when it is on, and opens it under the name', async () => {
    const wrapper = mount(OverlayChip, {
      props: { layer: { title: 'Data-Avalanche', color: '#fc0' }, selected: false },
      slots: { settings: '<label class="my-setting">All the history</label>' },
      global: {
        config: { globalProperties: { $gettext: (text: string) => text } as never },
        stubs: { FaIcon: true, InputSlider: true },
      },
    });
    expect(wrapper.find('.overlay-chip-config').exists()).toBe(false);
    await wrapper.setProps({ selected: true });
    expect(wrapper.find('.my-setting').exists()).toBe(false);
    await wrapper.find('.overlay-chip-config').trigger('click');
    expect(wrapper.find('.my-setting').exists()).toBe(true);
    // no slider without an opacity
    expect(wrapper.findComponent({ name: 'InputSlider' }).exists()).toBe(false);
    expect(wrapper.emitted('click')).toBeUndefined();
  });
});
