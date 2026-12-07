import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import { mapGlobal } from '../test-utils';

import MapLegend from './MapLegend.vue';

describe('MapLegend', () => {
  it('draws a ramp: its colours side by side, its first and last labels at its ends, its title on hover', () => {
    const wrapper = mount(MapLegend, {
      props: {
        entries: [
          {
            id: 'slopes',
            title: 'Expert slopes',
            ramp: true,
            items: [
              { color: 'red', label: '30°' },
              { color: 'blue', label: '50°+' },
            ],
          },
        ],
      },
      global: mapGlobal(),
    });
    const entry = wrapper.get('.c2c-map-slopes-legend');
    expect(entry.attributes('title')).toBe('Expert slopes');
    expect(entry.findAll('span').map((span) => span.text())).toEqual(['30°', '', '50°+']);
    expect(entry.get('.c2c-map-legend-bar').attributes('style')).toContain(
      'linear-gradient(to right, red 0%, red 50%, blue 50%, blue 100%)'
    );
  });

  it('lists the items of an entry under its title, each with its colour or its icon', () => {
    const wrapper = mount(MapLegend, {
      props: {
        entries: [
          {
            id: 'risk',
            title: 'Risk',
            items: [
              { color: 'green', label: 'Low' },
              { icon: '/high.svg', label: 'High' },
            ],
          },
        ],
      },
      global: mapGlobal(),
    });
    expect(wrapper.get('.c2c-map-risk-legend strong').text()).toBe('Risk');
    const items = wrapper.findAll('li');
    expect(items.map((item) => item.text())).toEqual(['Low', 'High']);
    expect(items[0].get('.c2c-map-legend-swatch').attributes('style')).toContain('green');
    expect(items[1].get('img').attributes('src')).toBe('/high.svg');
  });

  it('shows nothing without an entry', () => {
    expect(mount(MapLegend, { props: { entries: [] }, global: mapGlobal() }).html()).toBe('<!--v-if-->');
  });
});
