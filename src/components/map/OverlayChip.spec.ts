import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import OverlayChip from './OverlayChip.vue';

const mountChip = (props: Record<string, unknown> = {}) =>
  mount(OverlayChip, {
    props: { layer: { title: 'Weather stations', glyph: '<svg id="glyph"></svg>' }, ...props },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { FaIcon: true, InputSlider: true },
    },
  });

describe('OverlayChip', () => {
  it('shows its icon and its name, and tells a click', async () => {
    const wrapper = mountChip();
    expect(wrapper.text()).toBe('Weather stations');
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

  describe('with its settings in a popover', () => {
    const mountDensityChip = (props: Record<string, unknown> = {}) =>
      mount(OverlayChip, {
        attachTo: document.body,
        props: { layer: { title: 'Outings', color: '#f93' }, selected: true, settingsTitle: 'Activities', ...props },
        slots: { settings: '<button class="my-setting">Skiing</button>' },
        global: {
          config: {
            globalProperties: {
              $gettext: (text: string) => text,
              $ngettext: (one: string, many: string, n: number) => (n === 1 ? one : many).replace('%{n}', String(n)),
            } as never,
          },
          stubs: { FaIcon: true, InputSlider: true },
        },
      });

    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('opens them in a dialog next to the chip, not under it, from a gear that says so', async () => {
      const wrapper = mountDensityChip();
      const gear = wrapper.find('.overlay-chip-config');
      expect(gear.attributes('aria-haspopup')).toBe('dialog');
      expect(gear.attributes('aria-expanded')).toBe('false');
      expect(document.querySelector('.map-popover')).toBeNull();

      await gear.trigger('click');
      const popover = document.querySelector('.map-popover')!;
      expect(gear.attributes('aria-expanded')).toBe('true');
      expect(popover.getAttribute('role')).toBe('dialog');
      expect(document.getElementById(popover.getAttribute('aria-labelledby')!)!.textContent).toBe('Activities');
      expect(popover.querySelector('.my-setting')).not.toBeNull();
      // not in the chip, which keeps its size
      expect(wrapper.find('.overlay-chip-settings').exists()).toBe(false);
      expect(wrapper.find('.my-setting').exists()).toBe(false);
      expect(wrapper.emitted('click')).toBeUndefined();
      wrapper.unmount();
    });

    it('closes the popover on Escape, giving the focus back to the gear, on a click outside, and on its button', async () => {
      const wrapper = mountDensityChip();
      const gear = wrapper.find('.overlay-chip-config');
      const open = async () => {
        if (!document.querySelector('.map-popover')) await gear.trigger('click');
        expect(document.querySelector('.map-popover')).not.toBeNull();
        await new Promise((resolve) => setTimeout(resolve));
      };

      await open();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await wrapper.vm.$nextTick();
      expect(document.querySelector('.map-popover')).toBeNull();
      expect(document.activeElement).toBe(gear.element);

      await open();
      // a click in the popover keeps it
      document.querySelector('.my-setting')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await wrapper.vm.$nextTick();
      expect(document.querySelector('.map-popover')).not.toBeNull();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await wrapper.vm.$nextTick();
      expect(document.querySelector('.map-popover')).toBeNull();

      await open();
      (document.querySelector('.map-popover .close-button') as HTMLElement).click();
      await wrapper.vm.$nextTick();
      expect(document.querySelector('.map-popover')).toBeNull();
      wrapper.unmount();
    });

    it('closes it with the overlay, and says how many filters are on, on the gear', async () => {
      const wrapper = mountDensityChip({ badge: 3 });
      expect(wrapper.find('.overlay-chip-badge').text()).toBe('3');
      expect(wrapper.find('.overlay-chip-badge').attributes('aria-hidden')).toBe('true');
      const description = () => {
        const id = wrapper.find('.overlay-chip-config').attributes('aria-describedby');
        return id && document.getElementById(id)!.textContent;
      };
      expect(description()).toBe('3 active filters');
      await wrapper.setProps({ badge: 1 });
      expect(description()).toBe('1 active filter');
      await wrapper.setProps({ badge: 0 });
      expect(wrapper.find('.overlay-chip-badge').exists()).toBe(false);
      expect(description()).toBeUndefined();

      await wrapper.find('.overlay-chip-config').trigger('click');
      expect(document.querySelector('.map-popover')).not.toBeNull();
      await wrapper.setProps({ selected: false });
      expect(document.querySelector('.map-popover')).toBeNull();
      wrapper.unmount();
    });

    it('opens the dialog in the fullscreen element, which hides the body, and follows it', async () => {
      let fullscreenElement: Element | null = document.body.appendChild(document.createElement('div'));
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
      try {
        const wrapper = mountDensityChip();
        await wrapper.find('.overlay-chip-config').trigger('click');
        const popover = document.querySelector('.map-popover')!;
        expect(popover.parentElement).toBe(fullscreenElement);

        fullscreenElement = null;
        document.dispatchEvent(new Event('fullscreenchange'));
        await wrapper.vm.$nextTick();
        expect(popover.parentElement).toBe(document.body);
        wrapper.unmount();
      } finally {
        delete (document as { fullscreenElement?: Element | null }).fullscreenElement;
      }
    });

    it('keeps the slider of the opacity under the chip', async () => {
      const wrapper = mountDensityChip({ opacity: 0.5 });
      await wrapper.find('.overlay-chip-config').trigger('click');
      expect(wrapper.find('.overlay-chip-settings').exists()).toBe(true);
      expect(wrapper.findComponent({ name: 'InputSlider' }).exists()).toBe(true);
      expect(wrapper.find('.my-setting').exists()).toBe(false);
      wrapper.unmount();
    });
  });
});
