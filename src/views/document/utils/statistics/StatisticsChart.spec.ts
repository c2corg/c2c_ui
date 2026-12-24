import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import StatisticsChart from './StatisticsChart.vue';

import { emitMapTrackCursor } from '@/js/composables/map-track-cursor';
import bus from '@/js/event-bus';
import { computeProfile } from '@/js/geo/track-statistics';

describe('StatisticsChart', () => {
  afterEach(() => {
    bus.all.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // three points 100 m apart (EPSG:3857), 10 minutes apart
  const coords = [
    [700000, 5700000, 1000, 1600000000],
    [700100, 5700100, 1100, 1600000600],
    [700200, 5700200, 1250, 1600001200],
  ];
  const mountChart = () => {
    // jsdom has no layout
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    );
    return mount(StatisticsChart, {
      props: {
        profile: computeProfile([coords]),
        coords,
        series: {
          elevation: true,
          slope: false,
          terrainSlope: false,
          speed: false,
          verticalSpeed: false,
          pauses: false,
        },
        xMode: 'distance',
      },
      attachTo: document.body,
      global: { config: { globalProperties: { $gettext: (text: string) => text } as never } },
    });
  };

  it('keeps the tooltip within a chart as narrow as a phone', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(354);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(250);
    const wrapper = mountChart();
    await vi.waitFor(() => expect(wrapper.find('rect.overlay').exists()).toBe(true), { timeout: 10000 });

    for (const coord of coords) {
      emitMapTrackCursor({ coord: coord.slice(0, 2) });
      await nextTick();
      const left = parseFloat(wrapper.find<HTMLElement>('.statistics-chart-tooltip').element.style.left);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThanOrEqual(354 - 200);
    }
  });

  it('shows the point the pointer is at on the track of the map, or of the time of a label of the map', async () => {
    const wrapper = mountChart();
    await vi.waitFor(() => expect(wrapper.find('rect.overlay').exists()).toBe(true), { timeout: 10000 });
    const cursors: unknown[] = [];
    bus.on('elevation_profile', (event) => cursors.push(event));
    const tooltip = () => wrapper.find('.statistics-chart-tooltip');

    // near the second point
    emitMapTrackCursor({ coord: [700090, 5700110] });
    await nextTick();
    expect(tooltip().text()).toMatch(/Duration\s:\s0:10/);
    // at the time of the third one, wherever the pointer is (a place passed twice has two times)
    emitMapTrackCursor({ coord: [700000, 5700000], time: 1600001200 });
    await nextTick();
    expect(tooltip().text()).toMatch(/Duration\s:\s0:20/);
    emitMapTrackCursor(null);
    await nextTick();
    expect(tooltip().exists()).toBe(false);

    // the map shows the points, as for the pointer on the chart
    expect(cursors).toEqual([
      { action: 'cursor_move', coord: coords[1] },
      { action: 'cursor_move', coord: coords[2] },
      { action: 'cursor_end' },
    ]);

    // no longer once the chart is gone
    wrapper.unmount();
    cursors.length = 0;
    emitMapTrackCursor({ coord: [700090, 5700110] });
    expect(cursors).toEqual([]);
  });
});
