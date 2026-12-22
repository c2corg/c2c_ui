import { describe, expect, it } from 'vitest';

import {
  airspaceFamily,
  airspacesTilesUrl,
  airspacesUnder,
  airspaceTypeName,
  formatAirspaceLimit,
  icaoClassLetter,
  type AirspaceProperties,
} from './airspaces';

import config from '@/js/config';

// the units (0 m, 1 ft, 6 FL) and the references (0 GND, 1 MSL, 2 STD) of openAIP
const M = 0;
const FT = 1;
const FL = 6;
const GND = 0;
const MSL = 1;
const STD = 2;

const airspace = (id: string, lower: [number, number, number] | null, more: Partial<AirspaceProperties> = {}) => ({
  properties: {
    openaip_id: id,
    name: id,
    type: 4,
    ...(lower && { lower_value: lower[0], lower_unit: lower[1], lower_datum: lower[2] }),
    ...more,
  } as Record<string, unknown>,
});

describe('airspaces', () => {
  it('asks the API for the tiles', () => {
    expect(airspacesTilesUrl()).toBe(`${config.urls.api}/airspaces/tiles/{z}/{x}/{y}.mvt`);
  });

  it('reads the limits as pilots do, with metres when they are not', () => {
    expect(formatAirspaceLimit(0, FT, GND, 'Ground')).toBe('Ground');
    expect(formatAirspaceLimit(0, M, GND, 'Ground')).toBe('Ground');
    expect(formatAirspaceLimit(115, FL, STD, 'Ground')).toBe('FL 115 (≈ 3505 m)');
    expect(formatAirspaceLimit(4500, FT, MSL, 'Ground')).toBe('4500 ft AMSL (≈ 1372 m)');
    expect(formatAirspaceLimit(1000, FT, GND, 'Ground')).toBe('1000 ft AGL (≈ 305 m)');
    expect(formatAirspaceLimit(300, M, GND, 'Ground')).toBe('300 m AGL');
    expect(formatAirspaceLimit(2000, M, MSL, 'Ground')).toBe('2000 m AMSL');
    // a limit the tile left out, or a unit openAIP does not use
    expect(formatAirspaceLimit(undefined, undefined, undefined, 'Ground')).toBe('?');
    expect(formatAirspaceLimit(10, 3, MSL, 'Ground')).toBe('?');
  });

  it('sorts the types in three families, each type with its name', () => {
    expect([1, 2, 3, 8, 9, 25, 29].map(airspaceFamily)).toEqual(Array(7).fill('restricted'));
    expect([4, 7, 13, 14, 26, 34, 36].map(airspaceFamily)).toEqual(Array(7).fill('controlled'));
    expect([5, 6, 21, 28].map(airspaceFamily)).toEqual(Array(4).fill('other'));
    expect(airspaceTypeName(1)).toBe('Restricted area');
    expect(airspaceTypeName(28)).toBe('Air sports or recreational activity');
    expect(airspaceTypeName(34)).toBe('LTA');
    expect(airspaceTypeName(99)).toBe('Airspace');
  });

  it('gives the ICAO class as its letter, none for the special use airspaces', () => {
    expect([0, 3, 6].map(icaoClassLetter)).toEqual(['A', 'D', 'G']);
    expect(icaoClassLetter(8)).toBeNull();
    expect(icaoClassLetter(undefined)).toBeNull();
  });

  it('lists the airspaces under a click once each, from the ground up, an unknown floor last', () => {
    const under = airspacesUnder([
      airspace('tma', [4500, FT, MSL]),
      airspace('unknown', null),
      airspace('ctr', [0, FT, GND]),
      // the same polygon in the next tile
      airspace('tma', [4500, FT, MSL]),
      airspace('r', [115, FL, STD]),
      airspace('d', [1000, FT, GND]),
      airspace('cta', [1500, M, MSL]),
    ]);
    // above the ground first; then 4500 ft, 1500 m (4921 ft) and FL 115
    expect(under.map((item) => item.openaip_id)).toEqual(['ctr', 'd', 'tma', 'cta', 'r', 'unknown']);
  });
});
