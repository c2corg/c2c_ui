import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import NewSnowChart from './NewSnowChart.vue';

import type { NewSnow } from '@/js/apis/avalanche-bulletin-service';

// the fresh snow of the bulletin of the Mont-Blanc of 14 December: 11th to 16th
const newSnow: NewSnow = {
  elevation: 1800,
  days: [
    { date: '2026-12-11', min: 25, max: 30, precipitation: 0 },
    { date: '2026-12-12', min: 2, max: 3, precipitation: 0 },
    { date: '2026-12-13', min: 0, max: 0, precipitation: 0 },
    { date: '2026-12-14', min: 3, max: 7, precipitation: 0 },
    { date: '2026-12-15', min: 0, max: 0, precipitation: 0 },
    { date: '2026-12-16', min: 0, max: 0, precipitation: 0 },
  ],
};

const mountChart = (props: { newSnow: NewSnow; published?: string }) =>
  mount(NewSnowChart, {
    props,
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, unknown>) =>
            text.replace(/%\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? '')),
          $dateUtils: { toLocalizedString: (date: Date, format: string) => `${format}:${date.getDate()}` },
        } as never,
      },
    },
  });

describe('NewSnowChart', () => {
  it('draws the least and most fresh snow and the rain of each day, with their values', () => {
    const wrapper = mountChart({ newSnow });

    expect(wrapper.find('.chart-title').text()).toBe('Precipitation at 1800 m');
    expect(wrapper.findAll('.value').map((text) => text.text())).toEqual([
      '25',
      '30',
      '0',
      '2',
      '3',
      '0',
      '0',
      '0',
      '0',
      '3',
      '7',
      '0',
      '0',
      '0',
      '0',
      '0',
      '0',
      '0',
    ]);
    expect(wrapper.findAll('rect.min')).toHaveLength(6 + 1); // a bar per day, and the legend's
    // the bars: the bar of 30 is higher than the one of 25, the rain of 0 has none
    const heights = wrapper.findAll('rect[width="20"]').map((rect) => Number(rect.attributes('height')));
    expect(heights[1]).toBeGreaterThan(heights[0]);
    expect(heights[2]).toBe(0);
  });

  it('scales the axis to the highest value, by 10, 20 or 50', () => {
    const ticks = (max: number) =>
      mountChart({ newSnow: { days: [{ date: '2026-12-11', min: 0, max, precipitation: 0 }] } })
        .findAll('.axis text:not(.axis-title)')
        .map((text) => text.text());

    expect(ticks(30)).toEqual(['0', '10', '20', '30', '40']);
    expect(ticks(0)).toEqual(['0', '10', '20']);
    expect(ticks(60)).toEqual(['0', '20', '40', '60', '80']);
    expect(ticks(160)).toEqual(['0', '50', '100', '150', '200']);
  });

  it('marks the days after the publication as forecasts', () => {
    const wrapper = mountChart({ newSnow, published: '2026-12-14' });

    const forecasts = wrapper.findAll('text.forecast');
    expect(forecasts).toHaveLength(2);
  });

  it('names the forecasts in the text for assistive technology', () => {
    const description = mountChart({ newSnow, published: '2026-12-14' }).find('desc').text();

    expect(description.match(/\(forecast\)/g)).toHaveLength(2);
    expect(description).toContain('The days in italics are forecasts');
    expect(mountChart({ newSnow }).find('desc').text()).not.toContain('forecast');
  });

  it('keeps the figures for assistive technology', () => {
    const wrapper = mountChart({ newSnow });

    expect(wrapper.find('svg').attributes('role')).toBe('img');
    expect(wrapper.find('desc').text()).toContain('fresh snow 25 to 30 cm, rain 0 mm');
  });

  it('is not drawn without a day', () => {
    expect(
      mountChart({ newSnow: { elevation: 1800, days: [] } })
        .find('svg')
        .exists()
    ).toBe(false);
  });
});
