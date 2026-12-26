import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';

import IconOuting from './IconOuting.vue';

describe('IconOuting', () => {
  it('paints only in the color of the text, for any background', () => {
    const painted = mount(IconOuting)
      .findAll('path')
      .filter((path) => !path.element.closest('mask'));

    expect(painted.map((path) => path.attributes('fill'))).toEqual(['currentColor', 'currentColor']);
  });

  it('cuts the sun with its own mask, with several icons in the page', () => {
    const wrapper = mount(defineComponent({ render: () => h('div', [h(IconOuting), h(IconOuting)]) }));

    const ids = wrapper.findAll('mask').map((mask) => mask.attributes('id'));
    expect(new Set(ids).size).toBe(2);
    expect(wrapper.findAll('g[mask]').map((g) => g.attributes('mask'))).toEqual(ids.map((id) => `url(#${id})`));
  });
});
