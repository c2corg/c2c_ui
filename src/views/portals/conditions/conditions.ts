// The logic of the page of the conditions (/conditions): the snow figures, the danger, the rows of the table, their
// filters, sort and grouping. Pure functions: the time is always given.
import { isCurrent } from '@/components/yeti/avalanche-bulletin';
import type {
  AvalancheDangerDay,
  AvalancheDay,
  AvalancheRegion,
  AvalancheSnow,
  AvalancheTrend,
} from '@/js/apis/avalanche-bulletin-service';

export const DEFAULT_WINDOW = 3;
export const MAX_WINDOW = 7;
export const DEFAULT_ALTITUDE = 2000;
export const MIN_ALTITUDE = 1000;
export const MAX_ALTITUDE = 3000;
export const ALTITUDE_STEP = 100;
export const NEAREST_COUNT = 5;

// longitude, latitude
export type Position = [number, number];

// --- days

/** The day (YYYY-MM-DD) of a time in Europe/Paris, the calendar of the API, whatever the time zone of the browser */
export function parisDay(time = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(time));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

// --- the snow

// the snow of a region, by day
export type SnowDays = Map<string, AvalancheSnow>;

export function snowByRegion(days: AvalancheDay[]): Map<string, SnowDays> {
  const regions = new Map<string, SnowDays>();
  for (const { region, date, snow } of days) {
    if (!snow) continue;
    let byDay = regions.get(region);
    if (!byDay) regions.set(region, (byDay = new Map()));
    byDay.set(date, snow);
  }
  return regions;
}

export type Level = { value: number; elevation: number };

/**
 * The value at an altitude from values at some elevations: the one of that level, else interpolated between the two
 * around it, else the nearest one (never extrapolated). `elevation` is the altitude the value is for. Not rounded: the
 * values may be summed.
 */
export function atAltitude(levels: Level[], altitude: number): Level | null {
  if (!levels.length) return null;
  const sorted = [...levels].sort((a, b) => a.elevation - b.elevation);
  const above = sorted.findIndex((level) => level.elevation >= altitude);
  if (above === -1) return sorted[sorted.length - 1];
  if (above === 0 || sorted[above].elevation === altitude) return sorted[above];
  const [low, high] = [sorted[above - 1], sorted[above]];
  const ratio = (altitude - low.elevation) / (high.elevation - low.elevation);
  return { value: low.value + (high.value - low.value) * ratio, elevation: altitude };
}

export type NewSnow = {
  min: number;
  max: number;
  // the window: its first and last days
  from: string;
  to: string;
  // the days of the window with a figure, out of `window`: the others are missing, not dry
  covered: number;
  window: number;
  // the altitudes the figures are for, ascending
  elevations: number[];
};

const observed = (snow: AvalancheSnow | undefined) => snow?.new.filter((entry) => !entry.forecast) ?? [];

/**
 * The new snow over the `window` days up to the last observed day of the region, today or yesterday: null when the last
 * one is older, or there is none. Forecasts are never summed.
 */
export function newSnow(days: SnowDays | undefined, today: string, window: number, altitude: number): NewSnow | null {
  const last = [today, addDays(today, -1)].find((day) => observed(days?.get(day)).length);
  if (!last) return null;
  const elevations = new Set<number>();
  let min = 0;
  let max = 0;
  let covered = 0;
  for (let i = 0; i < window; i++) {
    const entries = observed(days!.get(addDays(last, -i)));
    const at = (bound: 'min' | 'max') =>
      atAltitude(
        entries.map((entry) => ({ elevation: entry.elevation, value: entry[bound] })),
        altitude
      );
    const low = at('min');
    const high = at('max');
    if (!low || !high) continue;
    covered++;
    min += low.value;
    max += high.value;
    elevations.add(low.elevation);
  }
  return {
    min: Math.round(min),
    max: Math.round(max),
    from: addDays(last, 1 - window),
    to: last,
    covered,
    window,
    elevations: [...elevations].sort((a, b) => a - b),
  };
}

export type Depth = { date: string; north: Level | null; south: Level | null };

function depthSide(snow: AvalancheSnow, side: 'north' | 'south', altitude: number): Level | null {
  const levels = snow.depth.flatMap((level) => {
    const value = level[side];
    return value === null ? [] : [{ elevation: level.elevation, value }];
  });
  const at = atAltitude(levels, altitude);
  return at && { ...at, value: Math.round(at.value) };
}

/** The depth of the last day that has one, today or yesterday */
export function snowDepth(days: SnowDays | undefined, today: string, altitude: number): Depth | null {
  for (const date of [today, addDays(today, -1)]) {
    const snow = days?.get(date);
    if (!snow) continue;
    const north = depthSide(snow, 'north', altitude);
    const south = depthSide(snow, 'south', altitude);
    if (north || south) return { date, north, south };
  }
  return null;
}

export type SnowLine = { date: string; north: number | null; south: number | null };

/** The lower limit of the snow cover: of the day of the depth, else of the last day that has one, today or yesterday */
export function snowLine(days: SnowDays | undefined, today: string, depthDay?: string): SnowLine | null {
  for (const date of depthDay ? [depthDay] : [today, addDays(today, -1)]) {
    const limit = days?.get(date)?.limit;
    if (limit && (limit.north !== null || limit.south !== null)) return { date, ...limit };
  }
  return null;
}

/** The middle of a range: what it is sorted and filtered by */
export const middle = ({ min, max }: { min: number; max: number }) => (min + max) / 2;

// --- the distance

const EARTH_RADIUS_KM = 6371;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** As the crow flies, in km */
export function haversine([lon1, lat1]: Position, [lon2, lat2]: Position): number {
  const a =
    Math.sin(radians(lat2 - lat1) / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(radians(lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export type Distance = { km: number; centerKm: number };

/**
 * To the nearest edge of the box of the region, 0 inside it: approximate, the box being larger than the region. The
 * distance to its center decides between equals.
 */
export function regionDistance(position: Position, region: Pick<AvalancheRegion, 'bbox' | 'center'>): Distance {
  const [west, south, east, north] = region.bbox;
  const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
  return {
    km: haversine(position, [clamp(position[0], west, east), clamp(position[1], south, north)]),
    centerKm: haversine(position, region.center),
  };
}

export const compareDistance = (a: Distance, b: Distance) => a.km - b.km || a.centerKm - b.centerKm;

// --- the rows

// one region, with all what the table shows of it
export type RegionRow = {
  id: string;
  name: string;
  country: string | null;
  countryName: string;
  region: AvalancheRegion | null;
  // its latest danger; none for a starred region without bulletin
  day: AvalancheDangerDay | null;
  status: 'current' | 'expired' | 'none';
  // the current maximum: null when unrated, expired or without bulletin, which is not a low danger
  danger: number | null;
  newSnow: NewSnow | null;
  depth: Depth | null;
  line: SnowLine | null;
  distance: Distance | null;
};

export type RowsInput = {
  latest: AvalancheDangerDay[];
  // null: they could not be loaded, the regions are then named by their id
  regions: AvalancheRegion[] | null;
  snow: Map<string, SnowDays>;
  starred: ReadonlySet<string>;
  window: number;
  altitude: number;
  position: Position | null;
  now: number;
  countryName: (code: string) => string;
};

/** A row for each region with a latest danger, or starred */
export function buildRows({
  latest,
  regions,
  snow,
  starred,
  window,
  altitude,
  position,
  now,
  countryName,
}: RowsInput): RegionRow[] {
  const today = parisDay(now);
  const regionById = new Map(regions?.map((region) => [region.id, region]));
  const dayById = new Map(latest.map((day) => [day.region, day]));
  const ids = new Set([...dayById.keys(), ...starred]);
  return [...ids].map((id) => {
    const region = regionById.get(id) ?? null;
    const day = dayById.get(id) ?? null;
    const status = !day ? 'none' : isCurrent(day, now) ? 'current' : 'expired';
    // without the regions of the API, the country is the prefix of the id
    const country = region ? region.country : id.slice(0, 2);
    const days = snow.get(id);
    const depth = snowDepth(days, today, altitude);
    return {
      id,
      name: region?.name ?? id,
      country,
      countryName: country ? countryName(country) : '',
      region,
      day,
      status,
      danger: status === 'current' ? day!.danger.max : null,
      newSnow: newSnow(days, today, window, altitude),
      depth,
      line: snowLine(days, today, depth?.date),
      distance: position && region ? regionDistance(position, region) : null,
    };
  });
}

/** The day most of the dangers are for (of the current ones, if any), the latest of equals */
export function commonDate(rows: RegionRow[]): string | null {
  const current = rows.filter((row) => row.status === 'current');
  const counts = new Map<string, number>();
  for (const row of current.length ? current : rows) {
    if (row.day) counts.set(row.day.date, (counts.get(row.day.date) ?? 0) + 1);
  }
  return [...counts].sort(([a, m], [b, n]) => n - m || b.localeCompare(a))[0]?.[0] ?? null;
}

// --- grouping

// the regions sharing a bulletin, or one alone
export type Group = { key: string; regions: RegionRow[] };

const compareNames = (a: RegionRow, b: RegionRow) =>
  a.countryName.localeCompare(b.countryName) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export function groupRows(rows: RegionRow[], grouped: boolean): Group[] {
  const groups = new Map<string, RegionRow[]>();
  for (const row of rows) {
    const groupId = grouped ? row.day?.danger.groupId : null;
    // never those with a null groupId
    const key = groupId ? `group-${groupId}-${row.day!.date}` : row.id;
    const members = groups.get(key);
    if (members) members.push(row);
    else groups.set(key, [row]);
  }
  return [...groups].map(([key, regions]) => ({ key, regions: regions.sort(compareNames) }));
}

/** What an open row is known by: the key of a group changes with each publication of its bulletin, its regions do not */
export const stableKey = ({ regions }: Group) => regions.map((row) => row.id).sort()[0];

/** The distance of a group is that of its nearest region */
export function groupDistance({ regions }: Group): Distance | null {
  return (
    regions
      .map((row) => row.distance)
      .filter((distance): distance is Distance => !!distance)
      .sort(compareDistance)[0] ?? null
  );
}

/**
 * A snow figure of a group, when all its regions have the same; 'differs' when they do not (sorting by it shows them
 * one by one), null when none has one
 */
export function sharedFigure<K extends 'newSnow' | 'depth' | 'line'>(
  { regions }: Group,
  key: K
): RegionRow[K] | 'differs' {
  const first = regions[0][key];
  const same = JSON.stringify(first);
  return regions.every((row) => JSON.stringify(row[key]) === same) ? first : 'differs';
}

// --- filters

export type Filters = {
  text: string;
  country: string;
  maxDanger: number | null;
  minSnow: number | null;
  maxKm: number | null;
};

// lower case, without accents
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function matchesRegion(row: RegionRow, { country, maxDanger, minSnow, maxKm }: Filters, words: string[]) {
  const name = normalize(row.name);
  return (
    words.every((word) => name.includes(word)) &&
    (!country || row.country === country) &&
    // a missing danger or figure does not pass
    (maxDanger === null || (row.danger !== null && row.danger <= maxDanger)) &&
    (minSnow === null || (!!row.newSnow && middle(row.newSnow) >= minSnow)) &&
    // without the position, the distance cannot filter
    (maxKm === null || !row.distance || row.distance.km <= maxKm)
  );
}

/** The groups with a region that passes all the filters, whole, those that pass first: the first one names the group */
export function filterGroups(groups: Group[], filters: Filters): Group[] {
  const words = normalize(filters.text).split(/\s+/).filter(Boolean);
  return groups.flatMap(({ key, regions }) => {
    const passes = new Set(regions.filter((row) => matchesRegion(row, filters, words)));
    return passes.size ? [{ key, regions: [...passes, ...regions.filter((row) => !passes.has(row))] }] : [];
  });
}

// --- sort

export const SORT_KEYS = [
  'name',
  'danger',
  'trend',
  'problems',
  'aspects',
  'snow',
  'depthN',
  'depthS',
  'lineN',
  'lineS',
  'distance',
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDirection = 'asc' | 'desc';

// the direction of the first click on a column
export const FIRST_DIRECTION: Record<SortKey, SortDirection> = {
  name: 'asc',
  danger: 'asc',
  trend: 'asc',
  problems: 'asc',
  aspects: 'asc',
  snow: 'desc',
  depthN: 'desc',
  depthS: 'desc',
  lineN: 'asc',
  lineS: 'asc',
  distance: 'asc',
};

// a group has no single snow figure, nor distance: the regions are then listed one by one
export const ungrouped = (key: SortKey) => ['snow', 'depthN', 'depthS', 'lineN', 'lineS', 'distance'].includes(key);

const TRENDS: Record<AvalancheTrend, number> = { decreasing: -1, steady: 0, increasing: 1 };

// what a row is sorted by: undefined when missing
function sortValue(group: Group, key: Exclude<SortKey, 'name'>): number[] | undefined {
  const row = group.regions[0];
  const value = (n: number | null | undefined) => (n === null || n === undefined ? undefined : [n]);
  const danger = row.status === 'current' ? row.day!.danger : null;
  switch (key) {
    case 'danger':
      return value(row.danger);
    case 'trend':
      return value(danger?.trend ? TRENDS[danger.trend] : null);
    case 'problems':
      return value(danger?.problems.length || null);
    case 'aspects':
      return value(danger?.aspects.length || null);
    case 'snow':
      return value(row.newSnow && middle(row.newSnow));
    case 'depthN':
      return value(row.depth?.north?.value);
    case 'depthS':
      return value(row.depth?.south?.value);
    case 'lineN':
      return value(row.line?.north);
    case 'lineS':
      return value(row.line?.south);
    case 'distance': {
      const distance = groupDistance(group);
      return distance ? [distance.km, distance.centerKm] : undefined;
    }
  }
}

/** Sorted by a column: the missing values always last, in both directions; equals by country and name */
export function sortGroups(groups: Group[], key: SortKey, direction: SortDirection): Group[] {
  const sign = direction === 'asc' ? 1 : -1;
  const byName = (a: Group, b: Group) => compareNames(a.regions[0], b.regions[0]);
  if (key === 'name') return [...groups].sort((a, b) => sign * byName(a, b));
  const values = new Map(groups.map((group) => [group, sortValue(group, key)]));
  return [...groups].sort((a, b) => {
    const x = values.get(a);
    const y = values.get(b);
    if (!x || !y) return x ? -1 : y ? 1 : byName(a, b);
    const difference = x.map((n, i) => n - y[i]).find((n) => n !== 0) ?? 0;
    return sign * difference || byName(a, b);
  });
}

/** The nearest regions that are not starred (those are listed already) */
export function nearest(rows: RegionRow[], starred: ReadonlySet<string>, count = NEAREST_COUNT): RegionRow[] {
  return rows
    .filter((row) => row.distance && !starred.has(row.id))
    .sort((a, b) => compareDistance(a.distance!, b.distance!))
    .slice(0, count);
}
