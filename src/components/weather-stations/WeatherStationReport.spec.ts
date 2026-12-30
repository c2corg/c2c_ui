import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import WeatherChart from './WeatherChart.vue';
import WeatherStationReport from './WeatherStationReport.vue';

import LoadingAnimation from '@/components/generics/LoadingAnimation.vue';
import c2c from '@/js/apis/c2c';
import type { WeatherStation } from '@/js/apis/c2c/schemas';
import { httpResponse } from '@/js/apis/http-test-utils';
import { fakeGettext } from '@/js/gettext-test-utils';

const NOW = Date.parse('2026-12-24T06:00:00Z');

const STATION: WeatherStation = {
  id: 'meteofrance:06073005',
  provider: 'meteofrance',
  network: null,
  code: '06073005',
  name: 'ISOLA 2000',
  elevation: 1912,
  kind: 'automatic',
  sensors: ['snow_depth', 'temperature'],
  metadata_url: 'https://donneespubliques.meteofrance.fr/metadonnees_publiques/fiches/fiche_06073005.pdf',
  attribution: 'Météo-France',
  license: 'Licence Ouverte 2.0',
  latest: {
    snow_depth: { value: 52, time: '2026-12-24T03:00:00Z' },
    temperature: { value: -1.4, time: '2026-12-24T04:00:00Z' },
  },
};

const observations = (station: WeatherStation = STATION) => ({
  station,
  times: ['2026-12-24T03:00:00Z', '2026-12-24T04:00:00Z'],
  series: { snow_depth: [52, null], temperature: [-1.2, -1.4] },
});

const answer = (data: unknown) =>
  vi.spyOn(c2c, 'getWeatherObservations').mockImplementation(() => Promise.resolve(httpResponse({ data })) as never);

const mountReport = (props: Record<string, unknown> = {}) =>
  mount(WeatherStationReport, {
    props: { stationId: STATION.id, station: STATION, ...props },
    global: {
      config: { globalProperties: { $gettext: fakeGettext, $language: { current: 'en-GB' } } as never },
      components: { LoadingAnimation },
      stubs: { FaIcon: true },
    },
  });
type Wrapper = ReturnType<typeof mountReport>;

const reading = (wrapper: Wrapper, key: string) => wrapper.find(`[data-test="reading-${key}"] dd`);
const links = (wrapper: Wrapper) =>
  wrapper.findAll('.weather-station-credit a').map((link) => [link.text(), link.attributes('href')]);

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('WeatherStationReport', () => {
  it('asks for the last 7 days of the station, the latest values shown meanwhile, each with its time', async () => {
    const get = answer(observations());
    const wrapper = mountReport();
    expect(get).toHaveBeenCalledWith(STATION.id, 7, expect.any(AbortSignal));
    expect(wrapper.find('[role="status"]').text()).toBe('Loading...');
    expect(reading(wrapper, 'snow_depth').text()).toContain('52\u00a0cm');
    expect(reading(wrapper, 'snow_depth').find('time').text()).toBe('24 Dec, 04:00');
    expect(reading(wrapper, 'temperature').find('time').text()).toBe('24 Dec, 05:00');

    await flushPromises();
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
    expect(wrapper.findComponent(WeatherChart).props()).toMatchObject({
      times: observations().times,
      snowDepth: [52, null],
      temperature: [-1.2, -1.4],
      manual: false,
    });
  });

  it('says the change over 24 hours and the precipitation, of a rain gauge too', () => {
    const station = {
      ...STATION,
      sensors: ['snow_depth', 'precipitation'],
      snow_depth_change_24h: 8,
      precipitation_24h: 12,
      latest: { ...STATION.latest, precipitation_24h: { value: 12, time: '2026-12-24T04:00:00Z' } },
    };
    answer(observations(station));
    const wrapper = mountReport({ station });
    expect(reading(wrapper, 'snow_change_24h').text()).toContain('+8\u00a0cm');
    expect(reading(wrapper, 'precipitation').find('strong').text()).toBe('12\u00a0mm');
    expect(reading(wrapper, 'precipitation').find('time').text()).toBe('24 Dec, 05:00');
  });

  it('does not show an old value as current, nor a value never measured', async () => {
    const station = {
      ...STATION,
      sensors: ['snow_depth', 'temperature', 'wind'],
      latest: { snow_depth: { value: 80, time: '2026-10-09T03:00:00Z' } },
    };
    answer(observations(station));
    const wrapper = mountReport({ station });
    await flushPromises();
    expect(reading(wrapper, 'snow_depth').classes()).toContain('is-stale');
    expect(reading(wrapper, 'snow_depth').text()).toContain('Old value');
    expect(reading(wrapper, 'snow_depth').find('time').text()).toBe('9 Oct, 05:00');
    expect(reading(wrapper, 'temperature').text()).toBe('No recent value');
    expect(reading(wrapper, 'wind_speed').text()).toBe('No recent value');
    expect(wrapper.find('[data-test="reading-wind_gust"]').exists()).toBe(false);
  });

  it('gives the wind in km/h, with its direction when of the same measure, and the gusts', async () => {
    const time = '2026-12-24T04:00:00Z';
    const station = {
      ...STATION,
      sensors: ['wind'],
      latest: {
        wind_speed: { value: 5, time },
        wind_direction: { value: 315, time },
        wind_gust: { value: 12, time },
      },
    };
    answer({ station, times: [time], series: { wind_speed: [5] } });
    const wrapper = mountReport({ station });
    await flushPromises();
    expect(reading(wrapper, 'wind_speed').find('strong').text()).toBe('18\u00a0km/h NW');
    expect(reading(wrapper, 'wind_gust').find('strong').text()).toBe('43\u00a0km/h');
    // no sensor of snow or temperature: no row for them
    expect(wrapper.findAll('.weather-station-readings > div')).toHaveLength(2);

    const older = {
      ...station,
      latest: { ...station.latest, wind_direction: { value: 90, time: '2026-12-23T00:00:00Z' } },
    };
    answer({ station: older, times: [time], series: { wind_speed: [5] } });
    const other = mountReport({ station: older });
    await flushPromises();
    expect(reading(other, 'wind_speed').find('strong').text()).toBe('18\u00a0km/h');
  });

  it('gives no direction to a calm (speed 0, direction 0), and names north the wind of 360°', async () => {
    const time = '2026-12-24T04:00:00Z';
    const wind = async (speed: number, direction: number) => {
      const latest = { wind_speed: { value: speed, time }, wind_direction: { value: direction, time } };
      const station = { ...STATION, sensors: ['wind'], latest };
      answer({ station, times: [time], series: { wind_speed: [speed], wind_direction: [direction] } });
      const wrapper = mountReport({ station });
      await flushPromises();
      return wrapper;
    };

    const calm = await wind(0, 0);
    expect(reading(calm, 'wind_speed').find('strong').text()).toBe('0\u00a0km/h');
    // nor anywhere else in what is read out
    expect(calm.text()).not.toMatch(/km\/h N/);
    // a breath of air shown as 0 km/h
    expect(
      reading(await wind(0.1, 0), 'wind_speed')
        .find('strong')
        .text()
    ).toBe('0\u00a0km/h');
    expect(
      reading(await wind(5, 360), 'wind_speed')
        .find('strong')
        .text()
    ).toBe('18\u00a0km/h N');
  });

  it('credits the provider and links its page and the charts of Météo-France', async () => {
    answer(observations());
    const wrapper = mountReport();
    expect(wrapper.find('.weather-station-credit span').text()).toBe('Data: Météo-France (Licence Ouverte 2.0)');
    expect(links(wrapper)).toEqual([['About this station', STATION.metadata_url]]);

    const id = 'meteofrance:06153400';
    const matched = mountReport({ stationId: id, station: { ...STATION, id, metadata_url: 'javascript:alert(1)' } });
    expect(links(matched)).toEqual([
      [
        'Météo-France chart',
        'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/MILLES.gif',
      ],
      [
        'Météo-France chart of the season',
        'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/MILLE.gif',
      ],
    ]);
  });

  it('links the site of SLF in its credit, as its terms ask', () => {
    answer(observations());
    const attribution = 'WSL Institute for Snow and Avalanche Research SLF (www.slf.ch)';
    const station = { ...STATION, provider: 'slf', attribution, license: 'CC BY 4.0', metadata_url: null };
    const wrapper = mountReport({ stationId: 'slf:WFJ2', station });
    expect(wrapper.find('.weather-station-credit span').text()).toBe(`Data: ${attribution} (CC BY 4.0)`);
    expect(links(wrapper)).toEqual([[attribution, 'https://www.slf.ch']]);
  });

  it('holds the values of an observer for old later than those of an automatic station', () => {
    // 40 hours before now
    const latest = { snow_depth: { value: 52, time: '2026-12-22T14:00:00Z' } };
    const classes = (kind: string) => {
      answer(observations());
      return reading(mountReport({ station: { ...STATION, provider: 'slf', kind, latest } }), 'snow_depth').classes();
    };
    expect(classes('manual')).not.toContain('is-stale');
    expect(classes('automatic')).toContain('is-stale');
  });

  it('says how the snow depth changed over 7 days, as old as the depth, and nothing when it is unknown', () => {
    const card = (change: number | null | undefined, time = '2026-12-24T03:00:00Z') => {
      answer(observations());
      const station = {
        ...STATION,
        snow_depth_change_7d: change,
        latest: { snow_depth: { value: 52, time } },
      };
      return reading(mountReport({ station }), 'snow_change');
    };
    expect(card(12).find('strong').text()).toBe('+12\u00a0cm');
    expect(card(-5).find('strong').text()).toBe('\u22125\u00a0cm');
    expect(card(0).find('strong').text()).toBe('0\u00a0cm');
    expect(card(null).exists()).toBe(false);
    expect(card(undefined).exists()).toBe(false);
    expect(card(12).classes()).not.toContain('is-stale');
    expect(card(12, '2026-12-20T03:00:00Z').classes()).toContain('is-stale');
  });

  it('takes the station of the observations over that of the list, which is read once', async () => {
    const fresh = { ...STATION, latest: { snow_depth: { value: 61, time: '2026-12-24T05:00:00Z' } } };
    answer(observations(fresh));
    const wrapper = mountReport();
    expect(reading(wrapper, 'snow_depth').find('strong').text()).toBe('52\u00a0cm');
    await flushPromises();
    expect(reading(wrapper, 'snow_depth').find('strong').text()).toBe('61\u00a0cm');
  });

  it('charts what the answer has: a variable without a value in the period is not in the series', async () => {
    answer({ station: STATION, times: ['2026-12-24T04:00:00Z'], series: { temperature: [-1.4] } });
    const wrapper = mountReport();
    await flushPromises();
    expect(wrapper.find('[data-test="snowDepth"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="temperature"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('No snow depth measured over the last 7 days.');
  });

  it('says when the station is read by an observer', async () => {
    const station = { ...STATION, kind: 'manual' };
    answer(observations(station));
    const wrapper = mountReport({ station });
    await flushPromises();
    expect(wrapper.text()).toContain('Read by an observer, once or twice a day.');
    expect(wrapper.findComponent(WeatherChart).props('manual')).toBe(true);
  });

  it('says there is nothing when the station has no observation', async () => {
    answer({ station: STATION, times: [], series: { snow_depth: [], temperature: [] } });
    const wrapper = mountReport();
    await flushPromises();
    expect(wrapper.text()).toContain('No observation over the last 7 days.');
    expect(wrapper.findComponent(WeatherChart).exists()).toBe(false);
  });

  it('says when the observations fail to load, and asks again on demand', async () => {
    const get = vi
      .spyOn(c2c, 'getWeatherObservations')
      .mockImplementationOnce(() => Promise.reject(new Error('429')) as never)
      .mockImplementation(() => Promise.resolve(httpResponse({ data: observations() })) as never);
    const wrapper = mountReport();
    await flushPromises();
    expect(wrapper.find('[role="alert"]').text()).toContain('could not be loaded');
    // what the list said stays
    expect(reading(wrapper, 'snow_depth').text()).toContain('52\u00a0cm');

    await wrapper.find('button').trigger('click');
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.findComponent(WeatherChart).exists()).toBe(true);
  });

  it('takes an answer that is not the one of the API for a failure', async () => {
    answer('<!doctype html>');
    const wrapper = mountReport();
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
  });

  it('takes the station of the observations when the list gave none', async () => {
    answer(observations());
    const wrapper = mountReport({ station: undefined });
    await flushPromises();
    expect(reading(wrapper, 'snow_depth').text()).toContain('52\u00a0cm');
  });

  it('cancels its request when the station changes, and when it goes', async () => {
    const get = vi.spyOn(c2c, 'getWeatherObservations').mockImplementation(() => new Promise(() => {}) as never);
    const wrapper = mountReport();
    const signal = (call: number) => get.mock.calls[call][2]!;
    await wrapper.setProps({ stationId: 'meteofrance:06153400' });
    expect(signal(0).aborted).toBe(true);
    expect(signal(1).aborted).toBe(false);
    wrapper.unmount();
    expect(signal(1).aborted).toBe(true);
  });
});
