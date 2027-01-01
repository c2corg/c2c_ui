import type { CheckAnswer, CheckedJourney, JourneySection } from '@/js/itinevert-search';

/**
 * A trip to plan on the page of a route (PlanATripSection), given by its url: the journey a check of Itinévert found
 * (CardItinevertJourney.vue), to see it in detail and change it. `trip=<lon>,<lat>,<date>,<HHMM>,<waypoint>`: from the
 * position (the address of the search, rounded), on the date, leaving after the time, to the access waypoint.
 */
export const TRIP_QUERY_KEY = 'trip';
/** The key of the state of the navigation (history.state) holding the check whose journeys the planner shows */
export const TRIP_STATE_KEY = 'itinevertCheck';

export type TripPrefill = {
  lon: number;
  lat: number;
  /** YYYY-MM-DD */
  date: string;
  /** The departure, in minutes from the midnight of the date */
  time: number;
  /** The access waypoint */
  waypoint: number;
  /** The check that found the trip: its journeys shown as they are, without asking them again */
  check?: CheckAnswer | null;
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

/** A Navitia date-time, YYYYMMDDTHHMMSS, from minutes from the midnight of a date (the next day after 24:00) */
export function navitiaDateTime(date: string, minutes: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + Math.floor(minutes / 1440));
  const inDay = minutes - Math.floor(minutes / 1440) * 1440;
  const hhmm = `${String(Math.floor(inDay / 60)).padStart(2, '0')}${String(inDay % 60).padStart(2, '0')}`;
  return `${day.toISOString().slice(0, 10).replace(/-/g, '')}T${hhmm}00`;
}

function navitiaSection(date: string, section: JourneySection) {
  return {
    type: section.type ?? undefined,
    mode: section.mode ?? undefined,
    duration: (section.arrival - section.departure) * 60,
    departure_date_time: navitiaDateTime(date, section.departure),
    arrival_date_time: navitiaDateTime(date, section.arrival),
    from: { name: section.from_name ?? undefined },
    to: { name: section.to_name ?? undefined },
    display_informations: {
      code: section.line ?? undefined,
      color: section.color ?? undefined,
      commercial_mode: section.commercial_mode ?? undefined,
      direction: section.direction ?? undefined,
    },
    geojson: { coordinates: section.coordinates },
  };
}

/**
 * A journey of a check (/itinevert/check) as the trip planner reads the journeys of Navitia: it shows the journey the
 * check found without asking it again
 */
export function navitiaJourney(date: string, journey: CheckedJourney) {
  return {
    departure_date_time: navitiaDateTime(date, journey.departure),
    arrival_date_time: navitiaDateTime(date, journey.arrival),
    duration: (journey.arrival - journey.departure) * 60,
    nb_transfers: journey.transfers,
    sections: (journey.sections ?? []).map((section) => navitiaSection(date, section)),
  };
}

/** The check of the state of the navigation, when it is the one of the trip (same date and access waypoint) */
export function checkOfTrip(state: unknown, trip: TripPrefill | null): CheckAnswer | null {
  const check = (state as Record<string, unknown> | null)?.[TRIP_STATE_KEY] as CheckAnswer | undefined;
  return trip && check?.outbound?.sections?.length && check.date === trip.date && check.waypoint === trip.waypoint
    ? check
    : null;
}
