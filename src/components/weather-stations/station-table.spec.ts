import { describe, expect, it } from 'vitest';

import { massifsOf, regionHolds, type ListedStation } from './station-table';

const station = (name: string, elevation: number, region?: string | null, country = 'FR') =>
  ({ id: name, name, elevation, region, country }) as ListedStation;

const naming = {
  names: new Map([
    ['FR-03', 'Mont-Blanc'],
    ['FR-10', 'Vanoise'],
  ]),
  countryName: (code: string) => ({ FR: 'France', IT: 'Italy' })[code] ?? code,
  otherName: (country: string) => `Other (${country})`,
  starred: new Set<string>(),
};

const summary = (massifs: ReturnType<typeof massifsOf>) =>
  massifs.map((massif) => [massif.name, massif.stations.map((s) => s.name)]);

describe('massifsOf', () => {
  const stations = [
    station('low', 1000, 'FR-10'),
    station('outside', 900, null, 'IT'),
    station('tour', 1500, 'FR-03'),
    station('high', 3000, 'FR-10'),
    station('unnamed', 2000, 'FR-99'),
  ];

  it('groups by massif, the highest station first, those outside any last', () => {
    expect(summary(massifsOf(stations, naming))).toEqual([
      ['FR-99', ['unnamed']],
      ['Mont-Blanc', ['tour']],
      ['Vanoise', ['high', 'low']],
      ['Other (Italy)', ['outside']],
    ]);
  });

  it('puts the starred massifs first', () => {
    const massifs = massifsOf(stations, { ...naming, starred: new Set(['FR-10']) });
    expect(massifs.map((massif) => massif.name)[0]).toBe('Vanoise');
  });

  it('keeps the order given, as for the nearest', () => {
    expect(massifsOf(stations, naming, { keepOrder: true }).map((massif) => massif.key)).toEqual([
      'FR-10',
      'country-IT',
      'FR-03',
      'FR-99',
    ]);
  });

  it('groups by country without the regions of the API', () => {
    const massifs = massifsOf([station('a', 1, undefined), station('b', 2, undefined, 'IT')], naming);
    expect(massifs.map((massif) => massif.name)).toEqual(['France', 'Italy']);
  });
});

describe('regionHolds', () => {
  it('holds a micro-region and its parts', () => {
    expect(regionHolds('FR-03', 'FR-03')).toBe(true);
    expect(regionHolds('AT-07', 'AT-07-14-01')).toBe(true);
    expect(regionHolds('CH-42', 'CH-4231')).toBe(true);
    expect(regionHolds('FR-0', 'FR-03')).toBe(false);
    expect(regionHolds('FR-03', null)).toBe(false);
  });
});
