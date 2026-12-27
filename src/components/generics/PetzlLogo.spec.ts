import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import PetzlLogo from './PetzlLogo.vue';

describe('PetzlLogo', () => {
  it('links to the site of the foundation, with the attributes of the page', () => {
    const link = mount(PetzlLogo, { attrs: { target: '_blank', class: 'mine' } }).get('a');
    expect(link.attributes('href')).toBe('https://fondation.petzl.com');
    expect(link.attributes('target')).toBe('_blank');
    expect(link.classes()).toEqual(['petzl-logo', 'mine']);
    expect(link.get('img').attributes('alt')).toBe('Fondation Petzl');
  });
});
