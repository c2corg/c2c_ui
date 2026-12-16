import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import ProblemIcon from './ProblemIcon.vue';

describe('ProblemIcon', () => {
  it('shows the pictogram of Météo-France for the types it has, passing the class of the parent', () => {
    const wrapper = mount(ProblemIcon, { props: { type: 'wind_slab', size: 40 }, attrs: { class: 'problem-icon' } });

    const image = wrapper.find('img');
    expect(image.exists()).toBe(true);
    expect(image.attributes('src')).toContain('wind_slab');
    expect(image.attributes('width')).toBe('40');
    expect(image.classes()).toContain('problem-icon');
    expect(wrapper.find('svg').exists()).toBe(false);
  });

  it('draws the others', () => {
    const wrapper = mount(ProblemIcon, { props: { type: 'cornices' } });

    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('svg').exists()).toBe(true);
  });

  it('is decorative without a title, named with one', () => {
    for (const type of ['gliding_snow', 'cornices']) {
      const decorative = mount(ProblemIcon, { props: { type } });
      const named = mount(ProblemIcon, { props: { type, title: 'Gliding snow' } });

      const [bare, labelled] = [decorative, named].map((wrapper) => wrapper.find('img, svg'));
      expect(bare.attributes('role')).toBeUndefined();
      expect(bare.attributes('aria-hidden') ?? bare.attributes('alt')).toMatch(/^(true|)$/);
      expect(bare.attributes('aria-label')).toBeUndefined();
      expect(labelled.attributes('aria-hidden')).toBeUndefined();
      expect(labelled.attributes('alt') ?? labelled.attributes('aria-label')).toBe('Gliding snow');
    }
  });

  it('is not fooled by the members of Object', () => {
    const wrapper = mount(ProblemIcon, { props: { type: 'constructor' } });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('svg').exists()).toBe(true);
  });
});
