// The weather stations as a table (WeatherStationTable.vue): the massifs they are in, on the page of the snow stations,
// and the stations of one massif, on the page of the conditions
import type { WeatherStation, WeatherStations } from '@/js/apis/c2c/schemas';

export type ListedStation = WeatherStation & { lon: number; lat: number };

export const listedStations = ({ features }: WeatherStations): ListedStation[] =>
  features.map(({ properties, geometry }) => ({
    ...properties,
    lon: geometry.coordinates[0],
    lat: geometry.coordinates[1],
  }));

// whether the region of an id holds the micro-region of a station: itself, or one of its parts (region_ids.py of
// v6_api). The regions of Switzerland also nest digit by digit: CH-4231 is in CH-42
export const regionHolds = (id: string, region: string | null | undefined) =>
  !!region && (region === id || region.startsWith(`${id}-`) || (/^CH-\d+$/.test(id) && region.startsWith(id)));

export type Massif = {
  key: string;
  // none for the stations outside the regions
  regionId: string | null;
  name: string;
  // empty where the name is the country
  country: string;
  countryName: string;
  stations: ListedStation[];
};

type Naming = {
  // by region id; a region without a name is named by its id
  names: ReadonlyMap<string, string>;
  countryName: (code: string) => string;
  // the name of the stations of a country outside the regions
  otherName: (countryName: string) => string;
  starred: ReadonlySet<string>;
};

const highestFirst = (a: ListedStation, b: ListedStation) =>
  (b.elevation ?? -Infinity) - (a.elevation ?? -Infinity) || a.name.localeCompare(b.name);

/**
 * The stations by massif: the starred massifs first, then by country and name, the stations outside the massifs last,
 * by country. With `keepOrder`, massifs and stations stay in the order given (nearest first).
 */
export function massifsOf(
  stations: ListedStation[],
  { names, countryName, otherName, starred }: Naming,
  { keepOrder = false, located = stations.some((station) => station.region) } = {}
): Massif[] {
  const massifs = new Map<string, Massif>();
  for (const station of stations) {
    const country = station.country ?? '';
    const regionId = station.region ?? null;
    const key = regionId ?? `country-${country}`;
    let massif = massifs.get(key);
    if (!massif) {
      const nameOfCountry = country ? countryName(country) : '';
      massif = {
        key,
        regionId,
        // an API without the regions: the country alone
        name: regionId ? (names.get(regionId) ?? regionId) : located ? otherName(nameOfCountry) : nameOfCountry,
        country: regionId ? country : '',
        countryName: nameOfCountry,
        stations: [],
      };
      massifs.set(key, massif);
    }
    massif.stations.push(station);
  }
  const list = [...massifs.values()];
  if (keepOrder) return list;
  for (const massif of list) massif.stations.sort(highestFirst);
  const rank = ({ regionId }: Massif) => (regionId === null ? 2 : starred.has(regionId) ? 0 : 1);
  return list.sort(
    (a, b) => rank(a) - rank(b) || a.countryName.localeCompare(b.countryName) || a.name.localeCompare(b.name)
  );
}
