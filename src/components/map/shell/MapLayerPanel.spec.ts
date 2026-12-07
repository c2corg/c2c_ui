import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';

import { mapGlobal } from '../test-utils';

import MapLayerPanel from './MapLayerPanel.vue';
import { useMapLayers } from './use-map-layers';

// the panel on the layers of a map, without the map
function mountPanel(props: Record<string, unknown> = {}, slots: Record<string, () => unknown> = {}) {
  const is3d = ref(false);
  const onChooseBase = vi.fn();
  let layers!: ReturnType<typeof useMapLayers>;
  const wrapper = mount(
    defineComponent({
      setup() {
        layers = useMapLayers({ settings: 'TestMap', base: 'OpenTopoMap', is3d, online: ref(true), onChooseBase });
        return () => h(MapLayerPanel, { layers, ...props }, slots);
      },
    }),
    { global: mapGlobal() }
  );
  const headers = () => wrapper.findAll('header').map((header) => header.text());
  const group = (index: number) => wrapper.findAll('.layer-group')[index];
  return { wrapper, layers, is3d, onChooseBase, headers, group };
}

afterEach(() => window.localStorage.removeItem('TestMap.preferences'));

describe('MapLayerPanel', () => {
  it('shows the base layers and the slopes, and the terrain in 3D only', async () => {
    const { wrapper, is3d, headers } = mountPanel();
    expect(headers()).toEqual(['Base layer', 'Slopes']);

    is3d.value = true;
    await wrapper.vm.$nextTick();
    expect(headers()).toEqual(['Base layer', 'Slopes', 'Terrain']);
  });

  it('shows the sections asked for, in their order, those of the owner in their slots', () => {
    const { headers, wrapper } = mountPanel(
      { sections: ['slopes', 'yeti', 'base'] },
      { yeti: () => [h('header', 'YETI'), h('div', { class: 'layer-group' })] }
    );
    expect(headers()).toEqual(['Slopes', 'YETI', 'Base layer']);
    expect(wrapper.findAll('.layer-group')).toHaveLength(3);
  });

  it('hides the sections left out', () => {
    const { headers } = mountPanel({ sections: ['base'] });
    expect(headers()).toEqual(['Base layer']);
  });

  it('is white on blue in the drawer of the map, dark on white in a side panel', () => {
    expect(mountPanel().wrapper.classes()).toContain('map-layer-panel--bluemode');
    expect(mountPanel({ mode: 'whitemode' }).wrapper.classes()).toContain('map-layer-panel--whitemode');
  });

  it('chooses a base layer, tells its category, and toggles the slopes with the grey map under them', async () => {
    const { wrapper, layers, onChooseBase, group } = mountPanel();

    await group(0).findAll('.layer-button')[1].trigger('click');
    expect(layers.base.value).toBe('ESRI World Imagery');
    expect(group(0).find('.selected').text()).toBe('ESRI World Imagery');
    expect(onChooseBase).toHaveBeenCalledWith('ortho');

    expect(wrapper.find('.grey-map-toggle').exists()).toBe(false);
    await group(1).findAll('.layer-button')[0].trigger('click');
    expect(layers.slopes.value).toEqual(['Expert slopes']);
    await wrapper.find('.grey-map-toggle input').setValue(false);
    // kept in the preferences of this map
    expect(JSON.parse(window.localStorage.getItem('TestMap.preferences')!).greyMap).toBe(false);
  });
});
