import { afterEach, describe, expect, it, vi } from 'vitest';

import { weatherObservations, weatherStations } from './schemas';

import c2c from '.';

// the examples of docs/weather-stations.md of v6_api
const properties = {
  id: 'meteofrance:06073005',
  provider: 'meteofrance',
  network: null,
  code: '06073005',
  name: 'ISOLA 2000',
  country: 'FR',
  elevation: 1912,
  kind: 'automatic',
  sensors: ['snow_depth', 'temperature'],
  metadata_url: 'https://...',
  attribution: 'Météo-France',
  license: 'Licence Ouverte 2.0',
  last_observation: '2026-12-24T03:00:00Z',
  latest: { snow_depth: { value: 52, time: '2026-12-24T03:00:00Z' } },
};
const list = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'meteofrance:06073005',
      geometry: { type: 'Point', coordinates: [7.15, 44.18] },
      properties,
    },
  ],
};
const observations = {
  station: properties,
  times: ['2026-12-24T02:00:00Z', '2026-12-24T03:00:00Z'],
  series: { snow_depth: [52, 52], temperature: [-1.2, null] },
};

const answer = (data: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(data)));
const urlOf = (spy: ReturnType<typeof answer>) => String(spy.mock.calls[0][0]).replace(/^.*?(\/weather)/, '$1');

afterEach(() => vi.restoreAllMocks());

describe('the weather stations of the API', () => {
  it('accept the answers of the contract', () => {
    expect(weatherStations.safeParse(list).error).toBeUndefined();
    expect(weatherObservations.safeParse(observations).error).toBeUndefined();
    // a station without elevation, without any observation yet
    const bare = { ...properties, elevation: null, latest: {}, last_observation: null, metadata_url: null };
    expect(weatherStations.safeParse({ ...list, features: [{ ...list.features[0], properties: bare }] }).error).toBe(
      undefined
    );
  });

  it('accept the changes over 24 hours, the precipitation and a rain gauge alone', () => {
    const gauge = {
      ...properties,
      sensors: ['precipitation'],
      latest: { precipitation_24h: { value: 12.4, time: '2026-12-24T03:00:00Z' } },
      snow_depth_change_24h: null,
      precipitation_24h: 12.4,
    };
    const parsed = weatherStations.safeParse({ ...list, features: [{ ...list.features[0], properties: gauge }] });
    expect(parsed.data?.features[0].properties).toMatchObject({ precipitation_24h: 12.4, snow_depth_change_24h: null });
  });

  it('asks for the stations', async () => {
    const all = answer(list);
    const { data } = await c2c.getWeatherStations();
    expect(urlOf(all)).toBe('/weather-stations');
    expect(data.features[0].properties.name).toBe('ISOLA 2000');
  });

  it('asks for the observations of a station over the last days', async () => {
    const fetchSpy = answer(observations);
    const { data } = await c2c.getWeatherObservations('meteofrance:06073005');
    expect(urlOf(fetchSpy)).toBe('/weather-stations/meteofrance:06073005/observations?days=7');
    expect(data.series.temperature).toEqual([-1.2, null]);
  });
});
