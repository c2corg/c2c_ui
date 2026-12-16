import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import SnowCoverChart from './SnowCoverChart.vue';

import type { SnowCover } from '@/js/apis/avalanche-bulletin-service';

// the snow cover of the bulletin of the Mont-Blanc of 14 December
const snowCover: SnowCover = {
  date: '2026-12-14',
  limitNorth: 1200,
  limitSouth: 1200,
  levels: [
    { elevation: 1500, north: 70, south: 45 },
    { elevation: 2000, north: 130, south: 120 },
    { elevation: 2500, north: 170, south: 160 },
  ],
};

const mountChart = (props: { snowCover: SnowCover }) =>
  mount(SnowCoverChart, {
    props,
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, string>) =>
            text.replace(/%\{(\w+)\}/g, (_, key: string) => params?.[key] ?? ''),
          $language: { current: 'en' },
          $dateUtils: { toLocalizedString: (date: Date) => date.toISOString().slice(0, 10) },
        } as never,
      },
      directives: { translate: {} },
    },
  });

describe('SnowCoverChart', () => {
  it('formats the elevations in zh_CN, which Intl only knows as zh-CN', () => {
    const wrapper = mount(SnowCoverChart, {
      props: { snowCover },
      global: {
        config: {
          globalProperties: {
            $gettext: (text: string, params?: Record<string, string>) =>
              text.replace(/%\{(\w+)\}/g, (_, key: string) => params?.[key] ?? ''),
            $language: { current: 'zh_CN' },
            $dateUtils: { toLocalizedString: () => '' },
          } as never,
        },
        directives: { translate: {} },
      },
    });

    expect(wrapper.find('.limits').text()).toContain('1,200 m');
  });

  it('draws the depth on each side at each elevation, the highest on top', () => {
    const wrapper = mountChart({ snowCover });

    const depths = wrapper.findAll('.depth').map((text) => text.text());
    // north on the left, south on the right, from the highest level
    expect(depths).toEqual(['170 cm', '160 cm', '130 cm', '120 cm', '70 cm', '45 cm']);
    const lines = wrapper.findAll('.depth-line line').map((line) => Number(line.attributes('y1')));
    expect(lines).toEqual([...lines].sort((a, b) => a - b));
    expect(wrapper.find('.limits').text()).toContain('North side: 1,200 m');
    expect(wrapper.find('.limits').text()).toContain('South side: 1,200 m');
  });

  it('keeps the figures for assistive technology', () => {
    const wrapper = mountChart({ snowCover });

    expect(wrapper.find('svg').attributes('role')).toBe('img');
    const description = wrapper.find('desc').text();
    expect(description).toContain('2,500 m: 170 cm (north), 160 cm (south)');
    expect(description).toContain('Continuous snow cover from 1,200 m (north side), 1,200 m (south side)');
  });

  it('is not drawn without a level', () => {
    expect(
      mountChart({ snowCover: { ...snowCover, levels: [] } })
        .find('svg')
        .exists()
    ).toBe(false);
  });

  it('copes with one side only, and no limit', () => {
    const wrapper = mountChart({
      snowCover: { levels: [{ elevation: 2000, north: 80 }] },
    });

    expect(wrapper.findAll('.depth').map((text) => text.text())).toEqual(['80 cm', '']);
    expect(wrapper.find('.limits').text()).not.toContain('North side');
    expect(wrapper.find('svg').html()).not.toContain('NaN');
  });

  it('says each limit of the continuous cover, alone or both, and keeps a limit above the highest level in the chart', () => {
    const only = (limits: Partial<SnowCover>) =>
      mountChart({ snowCover: { ...snowCover, ...limits } })
        .find('desc')
        .text();

    expect(only({ limitSouth: undefined })).toContain('Continuous snow cover from 1,200 m (north side)');
    expect(only({ limitNorth: undefined })).toContain('Continuous snow cover from 1,200 m (south side)');
    expect(only({})).toContain('from 1,200 m (north side), 1,200 m (south side)');

    // a limit above the highest level: the ground line stays inside the chart (320 high)
    const ground = mountChart({ snowCover: { ...snowCover, limitNorth: 4000 } })
      .find('path.ground')
      .attributes('d')!;
    const ys = [...ground.matchAll(/[ML]\d+(?:\.\d+)?,(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
  });
});
