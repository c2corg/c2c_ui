import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import ActivityPicker from './ActivityPicker.vue';

import { fakeGettext } from '@/js/gettext-test-utils';

let wrapper: ReturnType<typeof mountPicker>;

function mountPicker(modelValue: string[] = []) {
  const picker = mount(ActivityPicker, {
    props: { modelValue, 'onUpdate:modelValue': (value: string[]) => picker.setProps({ modelValue: value }) },
    attachTo: document.body,
    global: {
      config: { globalProperties: { $gettext: fakeGettext } as never },
      stubs: { IconActivity: { props: ['activity'], template: '<i :data-icon="activity" />' }, FaIcon: true },
    },
  });
  return picker;
}

const trigger = () => wrapper.find('[data-test="picker-trigger"]');
const panel = () => wrapper.find('.picker-panel');
const item = (activity: string) => wrapper.find(`[data-activity="${activity}"]`);
const shown = () =>
  trigger()
    .findAll('[data-icon]')
    .map((icon) => icon.attributes('data-icon'));

afterEach(() => wrapper.unmount());

describe('ActivityPicker', () => {
  it('overlaps a few activities when none is selected', () => {
    wrapper = mountPicker();
    expect(shown()).toEqual(['skitouring', 'rock_climbing', 'hiking', 'mountain_biking']);
    expect(panel().exists()).toBe(false);
  });

  it('shows two of the selected activities, in the order of the list, and counts the others', () => {
    wrapper = mountPicker(['hiking', 'skitouring']);
    expect(shown()).toEqual(['skitouring', 'hiking']);
    expect(trigger().find('.more').exists()).toBe(false);
    wrapper.unmount();

    wrapper = mountPicker(['hiking', 'paragliding', 'skitouring']);
    expect(shown()).toEqual(['skitouring', 'hiking']);
    expect(trigger().find('.more').text()).toBe('+1');
  });

  it('opens without selecting, then applies each touch', async () => {
    wrapper = mountPicker();
    await trigger().trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();

    await item('hiking').trigger('click');
    await item('skitouring').trigger('click');
    await item('hiking').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([[['hiking']], [['hiking', 'skitouring']], [['skitouring']]]);
    expect(panel().exists()).toBe(true);

    await wrapper.find('[data-test="all"]').trigger('click');
    expect(wrapper.props('modelValue')).toEqual([]);
  });

  it('folds on a click outside', async () => {
    wrapper = mountPicker();
    await trigger().trigger('click');
    document.body.click();
    await wrapper.vm.$nextTick();
    expect(panel().exists()).toBe(false);
  });

  it('folds on Escape, the focus back on the button', async () => {
    wrapper = mountPicker();
    await trigger().trigger('click');
    await item('hiking').trigger('keydown', { key: 'Escape' });
    expect(panel().exists()).toBe(false);
    expect(document.activeElement).toBe(trigger().element);
  });

  it('folds on a scroll of the user outside of it, not on a small one', async () => {
    wrapper = mountPicker();
    await trigger().trigger('click');
    document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 30, bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(panel().exists()).toBe(true);
    document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 30, bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(panel().exists()).toBe(false);
  });

  it('counts a wheel that scrolls by lines in pixels', async () => {
    wrapper = mountPicker();
    await trigger().trigger('click');
    const lines = { deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE, bubbles: true };
    document.body.dispatchEvent(new WheelEvent('wheel', lines));
    await wrapper.vm.$nextTick();
    expect(panel().exists()).toBe(false);
  });

  it('folds on a finger that scrolls outside of it, not on a shaky one', async () => {
    wrapper = mountPicker();
    await trigger().trigger('click');
    const finger = async (type: string, clientY: number) => {
      const event = Object.assign(new Event(type, { bubbles: true }), { touches: [{ clientY }] });
      document.body.dispatchEvent(event);
      await wrapper.vm.$nextTick();
    };
    await finger('touchstart', 300);
    await finger('touchmove', 270);
    expect(panel().exists()).toBe(true);
    await finger('touchmove', 250);
    expect(panel().exists()).toBe(false);
  });

  it('folds when the focus leaves it', async () => {
    wrapper = mountPicker();
    await trigger().trigger('click');
    await item('hiking').trigger('focusout', { relatedTarget: document.body });
    expect(panel().exists()).toBe(false);
  });
});
