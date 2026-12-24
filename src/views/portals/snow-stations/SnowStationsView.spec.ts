import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import SnowStationsView from './SnowStationsView.vue';
import { snowStations, weatherStationId } from './snow-stations';

import WeatherStationReport from '@/components/weather-stations/WeatherStationReport.vue';
import c2c from '@/js/apis/c2c';
import { httpResponse } from '@/js/apis/http-test-utils';
import * as geolocation from '@/js/geolocation';
import { fakeGettext } from '@/js/gettext-test-utils';
import * as toasts from '@/js/toast';

const feature = (id: string, name: string, properties: Record<string, unknown> = {}) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [7.15, 44.18] },
  properties: {
    id,
    name,
    provider: id.split(':')[0],
    attribution: 'Météo-France',
    license: 'Licence Ouverte 2.0',
    elevation: 1912,
    sensors: ['snow_depth'],
    latest: {},
    ...properties,
  },
});
// the list of the stations of the API, or the one of the nearest
const stations = (...features: ReturnType<typeof feature>[]) =>
  vi
    .spyOn(c2c, 'getWeatherStations')
    .mockImplementation(
      () => Promise.resolve(httpResponse({ data: { type: 'FeatureCollection', features } })) as never
    );
const failing = () =>
  vi.spyOn(c2c, 'getWeatherStations').mockImplementation(() => Promise.reject(new Error('404')) as never);

beforeEach(() => {
  // before the API has the routes
  failing();
});
afterEach(() => vi.restoreAllMocks());

const mountView = async (path: string) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/snow-stations', name: 'snow-stations', component: { render: () => null } }],
  });
  await router.push(path);
  const wrapper = mount(SnowStationsView, {
    global: {
      plugins: [router],
      config: { globalProperties: { $gettext: fakeGettext, $language: { current: 'en-GB' } } as never },
      directives: { translate: {} },
      stubs: { FaIcon: true, HtmlHeader: true, WeatherStationReport: true },
    },
  });
  return { wrapper, router };
};

const regionButton = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper'], label: string) =>
  wrapper.findAll('.region-toggle').find((button) => button.text().includes(label))!;

describe('SnowStationsView', () => {
  it('lists the stations of a massif one after the other', () => {
    const massifs = snowStations.map((station) => `${station.region}/${station.massif}`);
    const groups = massifs.filter((massif, index) => massif !== massifs[index - 1]);
    expect(groups).toEqual([...new Set(massifs)]);
  });

  it('requests no chart until a region is opened, then only its charts', async () => {
    const { wrapper, router } = await mountView('/snow-stations');
    expect(wrapper.findAll('img')).toHaveLength(0);

    await regionButton(wrapper, 'Corse').trigger('click');
    await flushPromises();

    expect(wrapper.findAll('img').map((img) => img.attributes('src'))).toEqual([
      'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/SPONDS.gif',
      'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/MANICS.gif',
    ]);
    expect(router.currentRoute.value.query.open).toBe('corsica');
  });

  it('opens the regions of the query, and expands then collapses them all', async () => {
    const { wrapper, router } = await mountView('/snow-stations?open=pyrenees,unknown');
    const pyrenees = snowStations.filter((station) => station.region === 'pyrenees');
    expect(wrapper.findAll('img')).toHaveLength(pyrenees.length);

    await wrapper.find('.buttons button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('img')).toHaveLength(snowStations.length);

    await wrapper.find('.buttons button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('img')).toHaveLength(0);
    expect(router.currentRoute.value.query.open).toBeUndefined();
  });

  it('follows the URL while the page stays: a link without regions closes them', async () => {
    const { wrapper, router } = await mountView('/snow-stations?open=corsica');
    expect(wrapper.findAll('img')).toHaveLength(2);

    await router.push('/snow-stations');
    await flushPromises();
    expect(wrapper.findAll('img')).toHaveLength(0);

    await regionButton(wrapper, 'Corse').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.open).toBe('corsica');
  });

  it('replaces a chart that fails to load', async () => {
    const { wrapper } = await mountView('/snow-stations?open=corsica');
    await wrapper.find('img').trigger('error');
    expect(wrapper.findAll('img')).toHaveLength(1);
    expect(wrapper.text()).toContain('Chart unavailable');
  });

  it('keeps its images alone, and says why, when the weather stations of the API cannot be read', async () => {
    const { wrapper } = await mountView('/snow-stations?open=corsica');
    await flushPromises();
    expect(wrapper.findAll('img')).toHaveLength(2);
    expect(wrapper.findAll('.chart-toggle')).toHaveLength(0);
    expect(wrapper.find('.near-me').exists()).toBe(false);
    expect(wrapper.find('.unavailable').text()).toBe('The weather stations are not available for now.');
  });

  it('takes an empty list of stations for unavailable: none harvested yet', async () => {
    stations();
    const { wrapper } = await mountView('/snow-stations?open=corsica');
    await flushPromises();
    expect(wrapper.find('.near-me').exists()).toBe(false);
    expect(wrapper.find('.unavailable').text()).toBe('The weather stations are not available for now.');
    expect(wrapper.findAll('img')).toHaveLength(2);
    expect(wrapper.find('.source').text()).toContain('Source:');
  });

  it('asks for the list once, and for a chart only when it is opened', async () => {
    const sponde = snowStations.find((station) => station.code === 'SPOND')!;
    const get = stations(feature(weatherStationId(sponde)!, 'SPONDE-NIVOSE'));
    const { wrapper } = await mountView('/snow-stations?open=corsica');
    await flushPromises();
    expect(get).toHaveBeenCalledOnce();
    // Maniccia is not in the list: its image alone
    expect(wrapper.findAll('.chart-toggle')).toHaveLength(1);
    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(false);
    expect(wrapper.findAll('img')).toHaveLength(2);

    const toggle = wrapper.find('.chart-toggle');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(wrapper.findComponent(WeatherStationReport).props()).toMatchObject({
      stationId: 'meteofrance:20007402',
      withoutGif: true,
    });
    await toggle.trigger('click');
    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(false);
  });

  it('finds the weather stations near the user, all of them, their values with their times', async () => {
    const get = stations(
      feature('meteofrance:06073005', 'ISOLA 2000', {
        distance: 2345,
        latest: {
          snow_depth: { value: 52, time: '2026-12-24T03:00:00Z' },
          temperature: { value: -1.4, time: '2026-10-01T03:00:00Z' },
        },
      }),
      feature('arpa_piemonte:PIE_001', 'Argentera', {
        distance: 23456,
        attribution: 'ARPA Liguria',
        license: 'CC BY 4.0',
      })
    );
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-24T06:00:00Z') });
    vi.spyOn(geolocation, 'getPosition').mockResolvedValue({ longitude: 7.15004, latitude: 44.18006 } as never);
    const { wrapper } = await mountView('/snow-stations');
    await flushPromises();
    get.mockClear();

    await wrapper.find('.near-me-button').trigger('click');
    await flushPromises();
    vi.useRealTimers();

    expect(get).toHaveBeenCalledExactlyOnceWith({ near: '7.150,44.180', limit: 10 }, expect.any(AbortSignal));
    const [isola, argentera] = wrapper.findAll('.nearby > li');
    expect(isola.text()).toContain('1912\u00a0m · 2.3 km away');
    expect(argentera.text()).toContain('23 km away');
    const [snow, temperature] = isola.findAll('li');
    expect(snow.text()).toContain('52\u00a0cm');
    expect(snow.find('time').text()).toBe('24 Dec, 04:00');
    expect(snow.classes()).not.toContain('is-stale');
    expect(temperature.classes()).toContain('is-stale');
    // each card credits its own provider
    expect(isola.find('.nearby-credit').text()).toBe('Data: Météo-France (Licence Ouverte 2.0)');
    expect(argentera.find('.nearby-credit').text()).toBe('Data: ARPA Liguria (CC BY 4.0)');
    expect(wrapper.find('.intro').text()).toContain('mountain weather stations');
    expect(wrapper.find('.source').text()).toContain('Source of the images:');

    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(false);
    await argentera.find('.chart-toggle').trigger('click');
    expect(wrapper.findComponent(WeatherStationReport).props('stationId')).toBe('arpa_piemonte:PIE_001');
    // the report gives the credit then
    expect(argentera.find('.nearby-credit').exists()).toBe(false);
  });

  it('says why there is no station near: a position refused, a failure, none found', async () => {
    // none near, not none at all: the list of all of them has one
    const get = stations(feature('meteofrance:06073005', 'ISOLA 2000'));
    const position = vi.spyOn(geolocation, 'getPosition').mockRejectedValueOnce(new Error('Location refused.'));
    const notify = vi.spyOn(toasts, 'notify').mockImplementation(() => {});
    const { wrapper } = await mountView('/snow-stations');
    await flushPromises();
    const button = wrapper.find('.near-me-button');

    await button.trigger('click');
    await flushPromises();
    expect(notify).toHaveBeenCalledWith('Location refused.', 'is-warning');
    expect(button.attributes('disabled')).toBeUndefined();

    position.mockResolvedValue({ longitude: 7, latitude: 44 } as never);
    get.mockImplementation(
      () => Promise.resolve(httpResponse({ data: { type: 'FeatureCollection', features: [] } })) as never
    );
    await button.trigger('click');
    await flushPromises();
    expect(wrapper.find('.near-me').text()).toContain('No weather station found.');

    get.mockImplementation(() => Promise.reject(new Error('429')) as never);
    await button.trigger('click');
    await flushPromises();
    expect(wrapper.find('.near-me [role="alert"]').text()).toBe('The stations near you could not be loaded.');
  });
});
