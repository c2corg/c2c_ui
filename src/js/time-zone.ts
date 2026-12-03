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

/**
 * The time of day of the date (14:05), in the time zone of the place, followed by its offset (09:00 UTC−4) when it is
 * not the local one at that date. Local time without time zone, or with an unknown one.
 */
export function formatTimeOfDay(date: Date, language: string, timeZone: string | null = null): string {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  try {
    if (timeZone && wallClock(date, timeZone) !== wallClock(date)) {
      return new Intl.DateTimeFormat(language, { ...options, timeZone, timeZoneName: 'shortOffset' }).format(date);
    }
  } catch {
    // a time zone the browser does not know: local time
  }
  return new Intl.DateTimeFormat(language, options).format(date);
}
