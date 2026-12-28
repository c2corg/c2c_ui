/**
 * A trip to plan on the page of a route (PlanATripSection), given by its url: the journey a check of Itinévert found
 * (CardItinevertJourney.vue), to see it in detail and change it. `trip=<lon>,<lat>,<date>,<HHMM>,<waypoint>`: from the
 * position (the address of the search, rounded), on the date, leaving after the time, to the access waypoint.
 */
export const TRIP_QUERY_KEY = 'trip';

export type TripPrefill = {
  lon: number;
  lat: number;
  /** YYYY-MM-DD */
  date: string;
  /** The departure, in minutes from the midnight of the date */
  time: number;
  /** The access waypoint */
  waypoint: number;
};

export function tripQueryValue(trip: TripPrefill): string {
  const time = Math.max(0, Math.min(trip.time, 24 * 60 - 1));
  const hhmm = `${String(Math.floor(time / 60)).padStart(2, '0')}${String(time % 60).padStart(2, '0')}`;
  return [trip.lon.toFixed(3), trip.lat.toFixed(3), trip.date, hhmm, trip.waypoint].join(',');
}

/** The trip of a `trip` parameter, null when there is none or it is invalid */
export function parseTripQuery(value: unknown): TripPrefill | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,2}(?:\.\d+)?),(\d{4}-\d{2}-\d{2}),([01]\d|2[0-3])([0-5]\d),(\d+)$/.exec(
    value
  );
  if (!match) {
    return null;
  }
  const [, lon, lat, date, hours, minutes, waypoint] = match;
  if (Math.abs(Number(lon)) > 180 || Math.abs(Number(lat)) > 90) {
    return null;
  }
  return {
    lon: Number(lon),
    lat: Number(lat),
    date,
    time: Number(hours) * 60 + Number(minutes),
    waypoint: Number(waypoint),
  };
}

/** "08:05" from minutes from midnight: the value of a time input */
export function timeInputValue(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
