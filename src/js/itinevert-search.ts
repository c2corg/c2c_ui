/**
 * The search of the routes reachable by public transport from a transport hub of a town (Itinevert).
 *
 * The API proposes the hubs of a town (/itinevert/hubs), then computes from a hub on a date the time on site of each
 * route (/itinevert/reachable). The route listings take `itv=<hub>,<date>` to keep the reachable routes of that search,
 * which must be computed first: the listing never calls Navitia. `itv=<hub>,<date>,oneway`: a one-way trip, the routes
 * reached by the outbound (the return another day, or from elsewhere), from the same search.
 */
import { HttpClient } from '@/js/apis/http';
import config from '@/js/config';

/** The parameter of the route listings */
export const ITINEVERT_QUERY_KEY = 'itv';

/**
 * The position of the address of the search, `lon,lat`: a parameter of the UI only (never sent to the listings), kept
 * in the url so that a reload or a link can still check a route from the address. Rounded to 3 decimals (about 100 m)
 * so that the exact address of someone is not in a url that can be shared.
 */
export const ITINEVERT_POSITION_QUERY_KEY = 'itvp';

export type Position = { lon: number; lat: number };

export type Hub = {
  /** The Navitia stop area: the origin of a search */
  id: string;
  name: string;
  lon: number;
  lat: number;
  /** The number of lines stopping at the hub */
  lines: number;
  /** The number of lines per physical mode (Train, Coach, Bus...) */
  modes: Record<string, number>;
  /** Whether the search of the date is already computed: an immediate answer */
  cached?: boolean;
  /** The distance from the address of the search, in meters */
  distance?: number;
  /** The page of the town (an article) whose access point chose the hub: none for a hub of the rule */
  page?: number;
};

export type HubsAnswer = { insee: string | null; hubs: Hub[]; day_class?: string };

/** The times are in minutes from the midnight of the date. No departure nor time on site for a one-way trip */
export type RouteAccess = {
  id: number;
  arrival: number;
  departure: number | null;
  arrival_waypoint_id: number;
  departure_waypoint_id: number | null;
  time_on_site: number | null;
  /** In minutes, null when unknown */
  duration: number | null;
};

export type ReachableAnswer = {
  origin: string;
  /** The name of the hub, null for a hub proposed before the API gave it */
  origin_name: string | null;
  /** Where the hub is, and the INSEE code of its town */
  origin_lon: number;
  origin_lat: number;
  origin_insee: string;
  date: string;
  day_class: string;
  /** The date the class of days was computed on */
  computed_on: string;
  waypoints: { id: number; arrival: number | null; departure: number | null }[];
  routes: RouteAccess[];
  /** A one-way trip: added by the interface, from its search */
  one_way?: boolean;
};

/** A section of a journey of the check: a walk, or a line from a stop to another */
export type JourneySection = {
  /** Of Navitia: public_transport, street_network, transfer, crow_fly... */
  type: string | null;
  /** The mode of a walk (walking...) */
  mode: string | null;
  departure: number;
  arrival: number;
  from_name: string | null;
  to_name: string | null;
  /** The code of the line */
  line: string | null;
  /** TER, Bus, Car... */
  commercial_mode: string | null;
  physical_mode: string | null;
  network: string | null;
  direction: string | null;
  /** Of the line, hexadecimal without # */
  color: string | null;
  text_color: string | null;
  /** The path, [lon, lat]: from stop to stop for a line without shape */
  coordinates: number[][];
};

/** A journey of the check, in minutes from the midnight of the date: from the address to the stop of the access */
export type CheckedJourney = {
  departure: number;
  arrival: number;
  transfers: number;
  /** None from an API before the sections */
  sections?: JourneySection[];
};

/** The access of a route with the real timetables of the date (/itinevert/check) */
export type CheckAnswer = {
  /** The address the route is checked from */
  lon: number;
  lat: number;
  date: string;
  waypoint: number;
  return_waypoint: number;
  arrival: number | null;
  departure: number | null;
  time_on_site: number | null;
  outbound: CheckedJourney | null;
  return: CheckedJourney | null;
  /** The outbound alone was checked */
  one_way?: boolean;
};

/** OneWay: a one-way trip, the return another day or from elsewhere */
export type ItinevertSearch = { origin: string; date: string; oneWay?: boolean };

const api = new HttpClient({ baseURL: config.urls.api });

/** The hubs of the town at a position; with the INSEE code of the town of an earlier answer, from the cache */
export function getHubs(lon: number, lat: number, date?: string, insee?: string) {
  const params: Record<string, string> = { lon: String(lon), lat: String(lat) };
  if (date) {
    params.date = date;
  }
  if (insee) {
    params.insee = insee;
  }
  return api.get<HubsAnswer>('/itinevert/hubs', { params });
}

/** The hubs of the page of a town (an article of soft mobility): the access waypoints associated to it */
export function getHubsOfPage(page: number, date?: string) {
  return api.get<HubsAnswer>('/itinevert/hubs', { params: date ? { page, date } : { page } });
}

/**
 * The real timetables of the date for the access waypoints of a route, from the address: two light requests of the API
 * (one for a one-way trip, without return waypoint), not cached by it
 */
export function getCheck(date: string, position: Position, waypoint: number, returnWaypoint: number | null) {
  const params: Record<string, string | number | boolean> = { lon: position.lon, lat: position.lat, date, waypoint };
  if (returnWaypoint === null) {
    params.one_way = true;
  } else {
    params.return_waypoint = returnWaypoint;
  }
  return api.get<CheckAnswer>('/itinevert/check', { params });
}

export function getReachable(search: ItinevertSearch) {
  const params: Record<string, string | boolean> = { origin: search.origin, date: search.date };
  if (search.oneWay) {
    params.one_way = true;
  }
  return api.get<ReachableAnswer>('/itinevert/reachable', { params });
}

/** The value of the `itv` parameter of a search */
export function toQueryValue(search: ItinevertSearch): string {
  return `${search.origin},${search.date}${search.oneWay ? ',oneway' : ''}`;
}

/** The search an answer of /itinevert/reachable is the one of */
export function searchOf(answer: ReachableAnswer): ItinevertSearch {
  return { origin: answer.origin, date: answer.date, ...(answer.one_way ? { oneWay: true } : {}) };
}

/**
 * The `itv` and `itvp` parameters of a search: the position (the address) is optional, and rounded, so that the exact
 * address of someone is not in a url that can be shared
 */
export function toSearchQuery(search: ItinevertSearch, position?: Position | null): Record<string, string> {
  const query: Record<string, string> = { [ITINEVERT_QUERY_KEY]: toQueryValue(search) };
  if (position) {
    query[ITINEVERT_POSITION_QUERY_KEY] = toPositionValue(position);
  }
  return query;
}

/** The search of an `itv` parameter, null when there is none or it is invalid */
export function parseQueryValue(value: unknown): ItinevertSearch | null {
  if (typeof value !== 'string') {
    return null;
  }
  const [origin, date, ...more] = value.split(',');
  if (
    !origin?.startsWith('stop_area:') ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ||
    !(more.length === 0 || (more.length === 1 && more[0] === 'oneway'))
  ) {
    return null;
  }
  return more.length ? { origin, date, oneWay: true } : { origin, date };
}

/** The value of the `itvp` parameter: the position rounded to 3 decimals (about 100 m) */
export function toPositionValue(position: Position): string {
  return `${position.lon.toFixed(3)},${position.lat.toFixed(3)}`;
}

/** The position of an `itvp` parameter, null when there is none or it is invalid */
export function parsePositionValue(value: unknown): Position | null {
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(value)) {
    return null;
  }
  const [lon, lat] = value.split(',').map(Number);
  return Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? { lon, lat } : null;
}

/** "08:35" from minutes from midnight, "+1 08:35" the next day */
export function formatMinutes(minutes: number): string {
  const day = Math.floor(minutes / 1440);
  const inDay = minutes - day * 1440;
  const time = `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
  return day > 0 ? `+${day} ${time}` : time;
}

/** "7 h 28" from minutes */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`;
}

/** Whether the time on site covers the duration of the route: null when the duration is unknown, or one-way */
export function fitsDuration(access: RouteAccess): boolean | null {
  return access.duration === null || access.time_on_site === null ? null : access.time_on_site >= access.duration;
}

/** A distance in meters, in kilometers with one decimal: 2.1 km (no decimal from 10 km) */
export function formatKilometers(meters: number): string {
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** Today in France (the day of the timetables), YYYY-MM-DD */
export function todayInFrance(now = new Date()): string {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
}

/**
 * The last day a search can ask for, YYYY-MM-DD: `days` after `today` (calendar days, no time zone involved). The API
 * refuses the dates beyond ITINEVERT_MAX_DAYS_AHEAD, which `config.itinevertMaxDaysAhead` must stay aligned with.
 */
export function maxSearchDate(today: string, days = config.itinevertMaxDaysAhead ?? 90): string {
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The id of the error of the API, as its views raise them (date_out_of_range, unknown_hub...) */
export function errorId(error: unknown): string | null {
  const response = (error as { response?: { status?: number; data?: { errors?: { description?: string }[] } } })
    ?.response;
  // a 404 without an error of the API: a server without the routes of Itinévert (not deployed yet)
  return response?.data?.errors?.[0]?.description ?? (response?.status === 404 ? 'itinevert_unavailable' : null);
}
