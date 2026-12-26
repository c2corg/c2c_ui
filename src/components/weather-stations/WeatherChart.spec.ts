import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import WeatherChart from './WeatherChart.vue';

import { fakeGettext } from '@/js/gettext-test-utils';

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-24T06:00:00Z');
// hourly times ending now
const times = (length: number) =>
  Array.from({ length }, (_, i) => new Date(NOW - (length - 1 - i) * HOUR).toISOString());

const mountChart = (props: Record<string, unknown>) =>
  mount(WeatherChart, {
    props: { times: times(5), sensors: ['snow_depth', 'temperature'], ...props },
    global: {
      config: { globalProperties: { $gettext: fakeGettext, $language: { current: 'en-GB' } } as never },
    },
  });
type Wrapper = ReturnType<typeof mountChart>;

const panel = (wrapper: Wrapper, name: 'snowDepth' | 'temperature') => wrapper.find(`[data-test="${name}"]`);
const sentences = (wrapper: Wrapper) => wrapper.findAll('figcaption p').map((p) => p.text());

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => vi.useRealTimers());

describe('WeatherChart', () => {
  it('has the snow depth and the temperature in two panels, each with its unit, the days under the last', () => {
    const wrapper = mountChart({ snowDepth: [23, 30, 40, 50, 54], temperature: [-5, -4, -3, -2, -1] });
    expect(wrapper.findAll('.weather-chart-title').map((title) => title.text())).toEqual([
      'Snow depth (cm)',
      'Temperature (°C)',
    ]);
    const days = (name: 'snowDepth' | 'temperature') => panel(wrapper, name).findAll('text[text-anchor="middle"]');
    expect(days('snowDepth')).toHaveLength(0);
    // on a narrow chart, the number of the day alone
    expect(days('temperature').map((text) => text.text())).toContain('23');
  });

  it('leaves a gap where there is no value: neither a joined line nor a zero', () => {
    const wrapper = mountChart({ temperature: [-5, -4, null, -2, -1] });
    const lines = panel(wrapper, 'temperature').findAll('.cold path.line');
    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.attributes('d')!.split('L').length)).toEqual([2, 2]);
  });

  it('draws the values alone between gaps as points', () => {
    const wrapper = mountChart({ snowDepth: [10, null, 12, null, 14] });
    expect(panel(wrapper, 'snowDepth').findAll('path')).toHaveLength(0);
    expect(panel(wrapper, 'snowDepth').findAll('circle.dot')).toHaveLength(3);
  });

  it('draws the readings of an observer as points, not a line', () => {
    const wrapper = mountChart({ manual: true, snowDepth: [10, 11, null, 13, 14], temperature: [-3, 2, -1, 1, -2] });
    expect(wrapper.findAll('path')).toHaveLength(0);
    expect(panel(wrapper, 'snowDepth').findAll('circle.dot')).toHaveLength(4);
    const temperatures = panel(wrapper, 'temperature').findAll('circle.dot');
    expect(temperatures.map((dot) => dot.classes('warm'))).toEqual([false, true, false, true, false]);
  });

  it('colors in orange the part of the temperature above 0 °C, cut at the line of 0', () => {
    const wrapper = mountChart({ temperature: [-4, -1, 3, 1, -2] });
    const temperature = panel(wrapper, 'temperature');
    const zero = Number(temperature.find('line.is-zero').attributes('y1'));
    const [warm, cold] = [
      temperature.find('clipPath[id$="-warm"] rect'),
      temperature.find('clipPath[id$="-cold"] rect'),
    ];
    expect(Number(warm.attributes('height'))).toBeCloseTo(zero);
    expect(Number(cold.attributes('y'))).toBeCloseTo(zero);
    for (const name of ['warm', 'cold']) {
      const part = temperature.find(`g.${name}`);
      expect(part.attributes('clip-path')).toContain(`-${name})`);
      expect(part.find('path.line').exists()).toBe(true);
    }
  });

  it('shows only what the station has, and says what its sensors did not measure', () => {
    const temperatureOnly = mountChart({ temperature: [1, 2, 3, 4, 5], sensors: ['temperature'] });
    expect(panel(temperatureOnly, 'snowDepth').exists()).toBe(false);
    expect(temperatureOnly.text()).not.toContain('snow depth');

    const silent = mountChart({ snowDepth: [null, null, null, null, null], temperature: [1, 2, 3, 4, 5] });
    expect(panel(silent, 'snowDepth').exists()).toBe(false);
    expect(sentences(silent)).toContain('No snow depth measured over the last 7 days.');

    const wind = mountChart({ sensors: ['wind'] });
    expect(wind.find('.weather-chart-panels').exists()).toBe(false);
    expect(sentences(wind)).toEqual(['No wind measured over the last 7 days.']);
  });

  it('sums up the chart in sentences, the times those of France', () => {
    const wrapper = mountChart({ snowDepth: [23, 30, 40, 50, 54], temperature: [-5, -8.8, -3, 2.5, -1] });
    expect(sentences(wrapper)).toEqual([
      'Snow depth over 7 days: lowest 23\u00a0cm (24 Dec, 03:00), highest 54\u00a0cm (24 Dec, 07:00).',
      'Temperature over 7 days: lowest -8.8\u00a0°C (24 Dec, 04:00), highest 2.5\u00a0°C (24 Dec, 06:00).',
      'Times are those of France (Europe/Paris).',
    ]);
  });

  it('leaves out what is older than 7 days', () => {
    const old = new Date(NOW - 8 * 24 * HOUR).toISOString();
    const wrapper = mountChart({ times: [old, times(1)[0]], snowDepth: [200, 50], sensors: ['snow_depth'] });
    expect(sentences(wrapper)[0]).toContain('lowest 50\u00a0cm');
    expect(sentences(wrapper)[0]).not.toContain('200');
  });

  it('reads the values with the arrow keys and the pointer, a missing one said so', async () => {
    const wrapper = mountChart({ snowDepth: [23, 30, 40, 50, null], temperature: [-5, -4, -3, -2, -1] });
    const panels = wrapper.find('.weather-chart-panels');
    const announced = () => wrapper.find('[aria-live]').text();
    expect(panels.attributes('tabindex')).toBe('0');

    await panels.trigger('keydown', { key: 'ArrowLeft' });
    expect(announced()).toBe('24 Dec, 07:00, Snow depth: no value, Temperature: -1\u00a0°C');
    await panels.trigger('keydown', { key: 'ArrowLeft' });
    expect(announced()).toBe('24 Dec, 06:00, Snow depth: 50\u00a0cm, Temperature: -2\u00a0°C');
    expect(wrapper.find('.weather-chart-tooltip').text()).toContain('50\u00a0cm');
    await panels.trigger('keydown', { key: 'Home' });
    expect(announced()).toContain('24 Dec, 03:00');
    await panels.trigger('keydown', { key: 'End' });
    expect(announced()).toContain('24 Dec, 07:00');

    await panels.trigger('blur');
    expect(wrapper.find('.weather-chart-tooltip').exists()).toBe(false);
    // the left edge of the chart: its first sample
    panels.element.dispatchEvent(new MouseEvent('pointermove', { clientX: 0 }));
    await nextTick();
    expect(wrapper.find('.weather-chart-tooltip').text()).toContain('23\u00a0cm');
    await panels.trigger('pointerleave');
    expect(wrapper.find('.weather-chart-tooltip').exists()).toBe(false);
  });

  it('keeps on screen what a finger read, once lifted', async () => {
    const wrapper = mountChart({ snowDepth: [23, 30, 40, 50, 54] });
    const panels = wrapper.find('.weather-chart-panels');
    const leave = Object.assign(new MouseEvent('pointerleave'), { pointerType: 'touch' });
    panels.element.dispatchEvent(new MouseEvent('pointerdown', { clientX: 0 }));
    panels.element.dispatchEvent(leave);
    await nextTick();
    expect(wrapper.find('.weather-chart-tooltip').exists()).toBe(true);
    await panels.trigger('blur');
    expect(wrapper.find('.weather-chart-tooltip').exists()).toBe(false);
  });

  it('draws the wind in km/h, the mean over the gusts, and says their strongest', () => {
    const wrapper = mountChart({
      sensors: ['wind'],
      windSpeed: [0, 5, 10, 5, 5],
      windGust: [5, 10, 20, 10, 5],
      windDirection: [0, 90, 270, 180, 0],
    });
    const wind = wrapper.find('[data-test="wind"]');
    expect(wind.find('.weather-chart-title').text()).toContain('Wind (km/h)');
    expect(wind.findAll('.weather-chart-key').map((key) => key.text())).toEqual(['Mean wind', 'Gusts']);
    expect(wind.findAll('g.gust path.line')).toHaveLength(1);
    expect(wind.findAll('g.speed path.line')).toHaveLength(1);
    expect(wind.findAll('path.area')).toHaveLength(0);
    expect(sentences(wrapper)[0]).toMatch(/mean wind up to 36\u00a0km\/h.*gusts up to 72\u00a0km\/h/);
  });

  it('draws the wind of an observer as points', () => {
    const wrapper = mountChart({ manual: true, windSpeed: [1, 2, 3, 4, 5] });
    const wind = wrapper.find('[data-test="wind"]');
    expect(wind.findAll('path')).toHaveLength(0);
    expect(wind.findAll('circle.dot')).toHaveLength(5);
  });

  it('reads the direction with the mean wind, none for a calm', async () => {
    const wrapper = mountChart({ windSpeed: [5, 5, 5, 0, 5], windDirection: [90, 90, 90, 0, 270] });
    const panels = wrapper.find('.weather-chart-panels');
    const read = async (key: string) => {
      await panels.trigger('keydown', { key });
      return wrapper.find('.weather-chart-tooltip').text();
    };
    expect(await read('End')).toContain('18\u00a0km/h W');
    expect(await read('ArrowLeft')).toContain('0\u00a0km/h');
    expect(wrapper.find('.weather-chart-tooltip').text()).not.toContain('N');
  });
});
