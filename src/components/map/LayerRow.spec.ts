import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import LayerRow from './LayerRow.vue';

// jsdom lays nothing out: the sizes and the position of the row are set by hand
function scrolledTo(row: Element, scrollLeft: number) {
  Object.defineProperties(row, {
    scrollLeft: { configurable: true, value: scrollLeft },
    clientWidth: { configurable: true, value: 100 },
    scrollWidth: { configurable: true, value: 300 },
  });
  row.dispatchEvent(new Event('scroll'));
}

describe('LayerRow', () => {
  it('shows an arrow on each side where there is more to scroll', async () => {
    const wrapper = mount(LayerRow, { global: { stubs: { FaIcon: true } } });
    const arrows = () => wrapper.findAll('.layer-row-arrow').map((arrow) => arrow.classes()[1]);
    const row = wrapper.find('.layer-group--row').element;
    expect(arrows()).toEqual([]);

    for (const [position, shown] of [
      [0, ['layer-row-arrow--right']],
      [100, ['layer-row-arrow--left', 'layer-row-arrow--right']],
      [200, ['layer-row-arrow--left']],
    ] as const) {
      scrolledTo(row, position);
      await wrapper.vm.$nextTick();
      expect(arrows()).toEqual(shown);
    }
  });
});
