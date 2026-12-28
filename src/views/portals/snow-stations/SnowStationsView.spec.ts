import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import SnowStationsView from './SnowStationsView.vue';

import WeatherStationReport from '@/components/weather-stations/WeatherStationReport.vue';
import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import c2c from '@/js/apis/c2c';
import { httpResponse } from '@/js/apis/http-test-utils';
import { getPosition } from '@/js/geolocation';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { region } from '@/views/portals/conditions/fixtures';

vi.mock('@/js/geolocation', () => ({ getPosition: vi.fn() }));

const feature = (name: string, [lon, lat]: number[], regionId: string | null | undefined, extra = {}) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: {
    id: `meteofrance:${name}`,
    provider: 'meteofrance',
    code: name,
    name,
    country: 'FR',
    elevation: 2000,
    kind: 'automatic',
    sensors: ['snow_depth'],
    attribution: 'Météo-France',
    license: 'Licence Ouverte 2.0',
    latest: { snow_depth: { value: 52, time: '2026-12-24T03:00:00Z' } },
    region: regionId,
    ...extra,
  },
});

const STATIONS = [
  feature('TOUR', [6.95, 46], 'FR-03', { snow_depth_change_7d: 12 }),
  feature('PORTE', [5.76, 45.29], 'FR-07'),
  feature('OUTSIDE', [2, 45], null),
];

const answer = (features: unknown[] = STATIONS) =>
  vi
    .spyOn(c2c, 'getWeatherStations')
    .mockImplementation(
      () => Promise.resolve(httpResponse({ data: { type: 'FeatureCollection', features } })) as never
    );

// every massif open, where a test is not about that
async function mountView(url = '/snow-stations?open=all') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/snow-stations', name: 'snow-stations', component: { render: () => null } },
      { path: '/snow-stations-images', name: 'snow-stations-images', component: { render: () => null } },
      { path: '/map', name: 'waypoints-map', component: { render: () => null } },
    ],
  });
  await router.push(url);
  const wrapper = mount(SnowStationsView, {
    global: {
      plugins: [router],
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $language: reactive({ current: 'fr' }),
        } as never,
      },
      directives: { translate: {} },
      stubs: { FaIcon: true, HtmlHeader: true, LoadingAnimation: true, WeatherStationReport: true },
    },
    // for the selection of a text, which needs the page in the document
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, router };
}

type Wrapper = Awaited<ReturnType<typeof mountView>>['wrapper'];
const rows = (wrapper: Wrapper) => wrapper.findAll('tr.st-row').map((row) => row.find('.st-station-name').text());
const massifs = (wrapper: Wrapper) => wrapper.findAll('.st-massif-name').map((name) => name.text());

enableAutoUnmount(afterEach);

beforeEach(() => {
  getPreferences('Conditions').clear();
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-24T06:00:00Z') });
  vi.spyOn(avalancheBulletins, 'getRegions').mockResolvedValue([
    region('FR-03', 'Mont-Blanc'),
    region('FR-07', 'Chartreuse'),
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('SnowStationsView', () => {
  it('lists the stations by massif from one request, without image, and links the charts', async () => {
    const get = answer();
    const { wrapper } = await mountView();
    expect(get).toHaveBeenCalledTimes(1);
    expect(massifs(wrapper)).toEqual(['Chartreuse', 'Mont-Blanc', 'Other (France)']);
    expect(wrapper.findAll('img')).toHaveLength(0);
    expect(wrapper.text()).toContain('Data: Météo-France (Licence Ouverte 2.0)');
    expect(wrapper.find('[data-station="meteofrance:TOUR"] .st-change').text()).toBe('+12\u00a0cm');
    expect(wrapper.find('[data-test="images-link"]').attributes('href')).toBe('/snow-stations-images');
  });

  it('credits each provider once, with a link to the site of SLF', async () => {
    const slf = { provider: 'slf', country: 'CH', attribution: 'SLF (www.slf.ch)', license: 'CC BY 4.0' };
    // 40 hours before now: current for an observer only
    const latest = { snow_depth: { value: 90, time: '2026-12-22T14:00:00Z' } };
    answer([
      ...STATIONS,
      feature('STUDY', [9.8, 46.8], 'CH-5123', { ...slf, id: 'slf:STUDY', kind: 'manual', latest }),
      feature('IMIS', [9.8, 46.8], 'CH-5123', { ...slf, id: 'slf:IMIS', latest }),
    ]);
    const { wrapper } = await mountView();
    const credit = wrapper.find('.st-credit');
    expect(credit.text()).toBe('Data: Météo-France (Licence Ouverte 2.0), SLF (www.slf.ch) (CC BY 4.0)');
    expect(credit.findAll('a').map((link) => [link.text(), link.attributes('href')])).toEqual([
      ['SLF (www.slf.ch)', 'https://www.slf.ch'],
    ]);
    const stale = (id: string) => wrapper.find(`[data-station="${id}"] .st-snow`).classes().includes('is-stale');
    expect([stale('slf:STUDY'), stale('slf:IMIS')]).toEqual([false, true]);
  });

  it('shows the report of a station when its row is clicked, not before', async () => {
    answer();
    const { wrapper } = await mountView();
    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(false);
    const row = wrapper.find('[data-station="meteofrance:TOUR"]');
    await row.trigger('click');
    expect(wrapper.findComponent(WeatherStationReport).props('stationId')).toBe('meteofrance:TOUR');
    expect(row.find('button').attributes('aria-expanded')).toBe('true');
    await row.trigger('click');
    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(false);
  });

  it('opens a row whatever is selected elsewhere, not the one whose text is selected', async () => {
    answer();
    const { wrapper } = await mountView();
    const row = wrapper.find('[data-station="meteofrance:TOUR"]');
    const selection = window.getSelection()!;

    selection.selectAllChildren(wrapper.find('.intro').element);
    await row.find('.st-change').trigger('click');
    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(true);

    selection.selectAllChildren(row.find('.st-change').element);
    await row.find('.st-change').trigger('click');
    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(true);
    // the button, also reached with the keyboard, always answers
    await row.find('button').trigger('click');
    expect(wrapper.findComponent(WeatherStationReport).exists()).toBe(false);
    selection.removeAllRanges();
  });

  it('shows the massifs closed but the starred ones, and keeps those opened in the URL', async () => {
    getPreferences('Conditions').set('stars', ['FR-03']);
    answer();
    const { wrapper, router } = await mountView('/snow-stations');
    const heading = (name: string) => wrapper.findAll('.st-massif-toggle').find((button) => button.text() === name)!;
    expect(rows(wrapper)).toEqual(['TOUR']);
    expect(heading('Chartreuse').attributes('aria-expanded')).toBe('false');

    await heading('Chartreuse').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.open).toBe('FR-03,FR-07');
    expect(rows(wrapper)).toEqual(['TOUR', 'PORTE']);

    await wrapper.find('[data-test="expand-all"]').trigger('click');
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(3);
    expect(wrapper.find('[data-test="expand-all"]').text()).toBe('Collapse all');
    await wrapper.find('[data-test="expand-all"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.open).toBe('none');
    expect(rows(wrapper)).toEqual([]);

    // the star is not the heading
    await wrapper.find('.st-massif .star-button').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.open).toBe('none');
  });

  it('opens the massif of its link and scrolls to it, keeping the hash when another is opened', async () => {
    answer();
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const { wrapper, router } = await mountView('/snow-stations#FR-07');
    expect(rows(wrapper)).toEqual(['PORTE']);
    expect(scroll).toHaveBeenCalledTimes(1);

    await wrapper.find('[data-massif="FR-03"] .st-massif-toggle').trigger('click');
    await flushPromises();
    expect(rows(wrapper)).toEqual(['PORTE', 'TOUR']);
    expect(router.currentRoute.value.hash).toBe('#FR-07');
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('opens what a search, the starred massifs or near me find', async () => {
    getPreferences('Conditions').set('stars', ['FR-07']);
    vi.mocked(getPosition).mockResolvedValue({ longitude: 5.7, latitude: 45.2 } as GeolocationCoordinates);
    answer();
    const { wrapper, router } = await mountView('/snow-stations?open=none');
    await wrapper.find('[data-test="text-filter"]').setValue('tour');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ q: 'tour' });
    expect(rows(wrapper)).toEqual(['TOUR']);

    await wrapper.find('[data-test="text-filter"]').setValue('');
    await flushPromises();
    await wrapper.find('[data-test="near"]').trigger('click');
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(3);

    expect(rows((await mountView('/snow-stations?mine=1')).wrapper)).toEqual(['PORTE']);
  });

  it('keeps loading until the names of the massifs, which order them, are there', async () => {
    let name!: (regions: ReturnType<typeof region>[]) => void;
    vi.mocked(avalancheBulletins.getRegions).mockReturnValue(new Promise((resolve) => (name = resolve)));
    answer();
    const { wrapper } = await mountView();
    expect(wrapper.find('.st-massif').exists()).toBe(false);
    name([region('FR-03', 'Mont-Blanc'), region('FR-07', 'Chartreuse')]);
    await flushPromises();
    expect(massifs(wrapper)).toEqual(['Chartreuse', 'Mont-Blanc', 'Other (France)']);
  });

  it('goes back to the top of the table when a filter changes further down', async () => {
    answer();
    const { wrapper } = await mountView();
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    vi.spyOn(wrapper.find('.station-table-wrap').element, 'getBoundingClientRect').mockReturnValue({
      top: -900,
    } as DOMRect);
    await wrapper.find('[data-test="text-filter"]').setValue('tour');
    await flushPromises();
    expect(scroll).toHaveBeenCalledWith({ top: -900, behavior: 'instant' });
  });

  it('filters by station or massif name, kept in the URL', async () => {
    answer();
    const { wrapper, router } = await mountView();
    await wrapper.find('[data-test="text-filter"]').setValue('chartr');
    await flushPromises();
    expect(rows(wrapper)).toEqual(['PORTE']);
    expect(router.currentRoute.value.query.q).toBe('chartr');

    await wrapper.find('[data-test="text-filter"]').setValue('nowhere');
    await flushPromises();
    await wrapper.find('[data-test="clear-filters"]').trigger('click');
    await flushPromises();
    expect(massifs(wrapper)).toHaveLength(3);
  });

  it('shows the changes over 24 hours and 7 days, and the precipitation, only when the API gives them', async () => {
    answer();
    const older = (await mountView()).wrapper;
    const headers = (wrapper: Wrapper) => wrapper.findAll('.st-columns th').map((th) => th.text());
    expect(headers(older)).toEqual(['Station', 'Snow depth', 'Snow change, 7 days', 'Temperature', 'Wind']);

    const time = '2026-12-24T03:00:00Z';
    answer([
      feature('TOUR', [6.95, 46], 'FR-03', { snow_depth_change_7d: 32, snow_depth_change_24h: 8 }),
      feature('PORTE', [5.76, 45.29], 'FR-07', { snow_depth_change_7d: -4, snow_depth_change_24h: null }),
      feature('GAUGE', [5.7, 45.3], 'FR-07', {
        sensors: ['precipitation'],
        latest: { precipitation_24h: { value: 12.4, time } },
        precipitation_24h: 12.4,
      }),
    ]);
    const { wrapper } = await mountView();
    expect(headers(wrapper)).toEqual([
      'Station',
      'Snow depth',
      'Snow change, 24 h / 7 days',
      'Temperature',
      'Precipitation, 24 h',
      'Wind',
    ]);
    const cell = (name: string, key: string) => wrapper.find(`[data-station="meteofrance:${name}"] .st-${key}`);
    expect(cell('TOUR', 'change').text()).toBe('+8 / +32\u00a0cm');
    expect(cell('PORTE', 'change').text()).toBe('\u2013 / \u22124\u00a0cm');
    expect(cell('GAUGE', 'change').text()).toContain('Not provided');
    expect(cell('GAUGE', 'precipitation').text()).toBe('12.4\u00a0mm'.replace('.', ','));
    expect(cell('TOUR', 'precipitation').text()).toContain('Not provided');
  });

  it('keeps only the stations with a current snow depth, in the URL', async () => {
    const snow = (time: string) => ({ latest: { snow_depth: { value: 10, time } } });
    answer([
      feature('TOUR', [6.95, 46], 'FR-03'),
      feature('OLD', [5.76, 45.29], 'FR-07', snow('2026-12-01T03:00:00Z')),
      feature('GAUGE', [5.7, 45.3], 'FR-07', { latest: {} }),
    ]);
    const { wrapper, router } = await mountView();
    await wrapper.find('[data-test="snow"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.snow).toBe('1');
    expect(rows(wrapper)).toEqual(['TOUR']);
    await wrapper.find('[data-test="snow"]').trigger('click');
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(3);
  });

  it('opens the massif and the report of the station of its link, and scrolls to it', async () => {
    answer();
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const { wrapper } = await mountView('/snow-stations#station=meteofrance:PORTE');
    expect(rows(wrapper)).toEqual(['PORTE']);
    expect(wrapper.findComponent(WeatherStationReport).props('stationId')).toBe('meteofrance:PORTE');
    expect(scroll).toHaveBeenCalledTimes(1);
    const map = wrapper.find('[data-test="show-on-map"]').attributes('href')!;
    expect(map).toMatch(/^\/map\?bbox=[\d,%C]+&overlays=nivoses$/);
    expect(wrapper.find('[data-test="station-link"]').attributes('href')).toBe(
      '/snow-stations#station=meteofrance:PORTE'
    );
  });

  it('keeps the massifs starred, shared with the conditions', async () => {
    getPreferences('Conditions').set('stars', ['FR-03']);
    answer();
    const { wrapper } = await mountView('/snow-stations?mine=1');
    expect(rows(wrapper)).toEqual(['TOUR']);
    await wrapper.find('.st-massif .star-button').trigger('click');
    await flushPromises();
    expect(getPreferences('Conditions').get('stars')).toEqual([]);
    expect(wrapper.find('[data-test="no-match"]').text()).toContain('Star a massif');
  });

  it('lists the nearest first, the position staying here', async () => {
    vi.mocked(getPosition).mockResolvedValue({ longitude: 5.7, latitude: 45.2 } as GeolocationCoordinates);
    const get = answer();
    const { wrapper } = await mountView();
    await wrapper.find('[data-test="near"]').trigger('click');
    await flushPromises();
    expect(rows(wrapper)).toEqual(['PORTE', 'TOUR', 'OUTSIDE']);
    expect(wrapper.find('.st-place').text()).toContain('km away');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('groups by country, without massif filter, with an API without regions', async () => {
    answer([feature('TOUR', [6.95, 46], undefined)]);
    const { wrapper } = await mountView('/snow-stations?mine=1');
    expect(wrapper.findAll('.st-massif-name')).toHaveLength(1);
    expect(wrapper.find('[data-test="mine"]').exists()).toBe(false);
    expect(wrapper.find('.st-change').text()).toContain('Not provided');
  });

  it('says when there is no station, and offers to retry after a failure', async () => {
    answer([]);
    expect((await mountView()).wrapper.find('[data-test="empty"]').exists()).toBe(true);

    const get = vi.spyOn(c2c, 'getWeatherStations').mockImplementation(() => Promise.reject(new Error('503')) as never);
    const { wrapper } = await mountView();
    get.mockImplementation(
      () => Promise.resolve(httpResponse({ data: { type: 'FeatureCollection', features: STATIONS } })) as never
    );
    await wrapper.find('[data-test="retry"]').trigger('click');
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(3);
  });
});
