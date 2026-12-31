import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import MapPlaceSearch from './MapPlaceSearch.vue';

import photon from '@/js/apis/photon';

const place = { geometry: { coordinates: [6.87, 45.92] }, properties: { name: 'Chamonix', country: 'France' } };

function mountSearch() {
  vi.spyOn(photon, 'getPropositions').mockReturnValue({ data: { features: [place] } } as never);
  return mount(MapPlaceSearch, {
    props: { shown: true, onTop: false, center: () => [6, 45] as [number, number] },
    attachTo: document.body,
    global: {
      stubs: { LoadingAnimation: true },
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'fr' } } as never },
    },
  });
}

describe('MapPlaceSearch', () => {
  it('proposes places from 3 letters, and gives the one clicked', async () => {
    const wrapper = mountSearch();
    const input = wrapper.find('input');
    const propositions = () => wrapper.find('.ol-control-recenter-on-propositions');

    await input.setValue('ch');
    expect(propositions().isVisible()).toBe(false);
    await input.setValue('cha');
    expect(photon.getPropositions).toHaveBeenLastCalledWith('cha', 'fr', [6, 45]);
    expect(propositions().isVisible()).toBe(true);

    await wrapper.find('li').trigger('click');
    expect(wrapper.emitted('select')).toEqual([[place]]);
    expect(propositions().isVisible()).toBe(false);
    expect(input.element.value).toBe('');
    wrapper.unmount();
  });

  it('keeps them while the focus goes to them, and closes them once it leaves', async () => {
    const wrapper = mountSearch();
    const input = wrapper.find('input');
    const propositions = () => wrapper.find('.ol-control-recenter-on-propositions');

    input.element.focus();
    await input.setValue('cha');
    wrapper.find('li').element.focus();
    await wrapper.vm.$nextTick();
    expect(propositions().isVisible()).toBe(true);

    wrapper.find('li').element.blur();
    await wrapper.vm.$nextTick();
    expect(propositions().isVisible()).toBe(false);
    wrapper.unmount();
  });
});
