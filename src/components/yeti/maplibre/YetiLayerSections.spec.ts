import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import YetiLayerSections from './YetiLayerSections.vue';

import { useYetixStore } from '@/components/yeti/yetix';
import { toast } from '@/js/toast';

vi.mock('@/js/toast', () => ({ toast: vi.fn() }));

const mountSections = () =>
  mount(YetiLayerSections, {
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { FaIcon: true, InputSlider: true },
      directives: { translate: {} },
    },
  });

describe('YetiLayerSections', () => {
  it('shows the layers the store was given, not the holes of its selector', async () => {
    const Yetix = useYetixStore();
    Yetix.addLayerToYetiLayersSelector({ title: 'Extent', checked: false, image: 'yeti-extent.jpg' }, 1);
    const wrapper = mountSections();
    expect(wrapper.findAll('.layer-button').map((button) => button.text())).toEqual(['Extent']);
  });
  it('runs the action of a layer on a click', async () => {
    const Yetix = useYetixStore();
    const action = vi.fn();
    Yetix.addLayerToYetiLayersSelector({ title: 'Risk', checked: false, action }, 0);
    const wrapper = mountSections();
    await wrapper.find('.layer-button').trigger('click');
    expect(action).toHaveBeenCalledOnce();
  });
  it('says why a layer cannot be shown yet, and does not run its action', async () => {
    const Yetix = useYetixStore();
    const action = vi.fn();
    Yetix.addLayerToYetiLayersSelector(
      {
        title: 'Risk',
        checked: false,
        action,
        disabled: { condition: true, title: 'No risk', message: 'Compute one' },
      },
      0
    );
    const wrapper = mountSections();
    await wrapper.find('.layer-button').trigger('click');
    await nextTick();
    await nextTick();
    expect(action).not.toHaveBeenCalled();
    expect(wrapper.find('.yeti-toast').text()).toContain('Compute one');
    expect(toast).toHaveBeenCalled();
  });
  it('puts a new opacity in the layer of the store', async () => {
    const Yetix = useYetixStore();
    Yetix.addLayerToYetiLayersSelector({ title: 'Risk', checked: true, opacity: 0.9 }, 0);
    const wrapper = mountSections();
    wrapper.findComponent({ name: 'LayerButton' }).vm.$emit('update:opacity', 0.4);
    expect(Yetix.yetiLayersSelector[0].opacity).toBe(0.4);
  });
});
