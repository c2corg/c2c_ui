/*
 * The times of a document in the time zone of its place: the times of a track abroad, read where they were recorded
 * (an outing in Canada at 09:00, not 15:00 for a reader in France).
 */
import { toLonLat } from '@/js/geo/projection';

/**
 * The IANA time zone of the point (a GeoJSON point in EPSG:3857, as the API gives it), or null: no point, or the lookup
 * could not be loaded (offline before the service worker got it). Its data is loaded only when asked for.
 */
export async function timeZoneOf(geom: string | null | undefined): Promise<string | null> {
  let coordinates: unknown;
  try {
    ({ coordinates } = JSON.parse(geom ?? '') as { coordinates: unknown });
  } catch {
    return null;
  }
  if (!Array.isArray(coordinates) || !coordinates.slice(0, 2).every(Number.isFinite) || coordinates.length < 2) {
    return null;
  }
  try {
    const { default: tzLookup } = await import('@photostructure/tz-lookup');
    const [longitude, latitude] = toLonLat(coordinates as number[]);
    return tzLookup(latitude!, longitude!);
  } catch {
    return null;
  }
}

// the wall clock time (to the minute) of the date, in the time zone or the local one
const wallClock = (date: Date, timeZone?: string) =>
  new Intl.DateTimeFormat('en', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).format(date);

/** Intl wants a BCP 47 language: zh-CN, not zh_CN */
const intlLanguage = (language: string) => language.replace('_', '-');

/**
 * The offset of the time zone at that date (UTC−4, GMT-4 in English), when it is not the local one then: null with the
 * local offset (summer time included) or an unknown time zone.
 */
export function offsetLabel(date: Date, language: string, timeZone: string | null): string | null {
  try {
    if (!timeZone || wallClock(date, timeZone) === wallClock(date)) {
      return null;
    }
    return (
      new Intl.DateTimeFormat(intlLanguage(language), { timeZone, timeZoneName: 'shortOffset' })
        .formatToParts(date)
        .find((part) => part.type === 'timeZoneName')?.value ?? null
    );
  } catch {
    // a time zone the browser does not know
    return null;
  }
}

/**
 * The time of day of the date (14:05), in the time zone of the place, followed by its offset (09:00 UTC−4) when it is
 * not the local one at that date. Local time without time zone, or with an unknown one.
 */
export function formatTimeOfDay(date: Date, language: string, timeZone: string | null = null): string {
  const offset = offsetLabel(date, language, timeZone);
  const time = new Intl.DateTimeFormat(intlLanguage(language), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(offset ? { timeZone: timeZone! } : {}),
  }).format(date);
  return offset ? `${time} ${offset}` : time;
}

/** The day (YYYY-MM-DD) of the date in the time zone, or the local one */
export function dayIn(date: Date, timeZone: string | null = null): string {
  const day = (zone?: string) => {
    const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(date)
      .reduce<Record<string, string>>((all, { type, value }) => ({ ...all, [type]: value }), {});
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
  try {
    return day(timeZone ?? undefined);
  } catch {
    // a time zone the browser does not know
    return day();
  }
}

// the offset written in an ISO 8601 date (+01:00, -0500), in minutes: none for Z (UTC, not the time of the place)
const ownOffset = (date: string) => {
  const match = /([+-])(\d{2}):?(\d{2})$/.exec(date);
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : null;
};

/**
 * The time of a tracker activity as its date writes it, with the offset of its place (2026-10-31T13:47:32+01:00:
 * 13:47:32), for dayjs to read as a local time; a date without its own offset (Z) as it is.
 */
export const ownWallClock = (date: string) => (ownOffset(date) === null ? date : date.slice(0, 19));

/**
 * The day of a date some seconds later: in the offset the date is written with (a tracker activity: the time of its
 * place), else in the time zone, or the local one.
 */
export function dayAfter(date: string, seconds: number, timeZone: string | null = null): string {
  const time = Date.parse(date) + seconds * 1000;
  const offset = ownOffset(date);
  return offset === null ? dayIn(new Date(time), timeZone) : new Date(time + offset * 60000).toISOString().slice(0, 10);
}

/** The time zone of the start of a track (geom_detail: GeoJSON in EPSG:3857), or null (see timeZoneOf()) */
export function trackTimeZone(geomDetail: string | null | undefined): Promise<string | null> {
  let start: unknown;
  try {
    const { type, coordinates } = JSON.parse(geomDetail ?? '') as { type: string; coordinates: unknown[] };
    start =
      type === 'LineString' ? coordinates[0] : type === 'MultiLineString' ? (coordinates[0] as unknown[])?.[0] : null;
  } catch {
    return Promise.resolve(null);
  }
  return Array.isArray(start)
    ? timeZoneOf(JSON.stringify({ type: 'Point', coordinates: start.slice(0, 2) }))
    : Promise.resolve(null);
}
