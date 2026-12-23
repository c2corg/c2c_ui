// What the page of the conditions shows, in the query of its URL, so that a view can be bookmarked and shared. The
// position is never written there.
import {
  ALTITUDE_STEP,
  DEFAULT_ALTITUDE,
  DEFAULT_WINDOW,
  FIRST_DIRECTION,
  MAX_ALTITUDE,
  MAX_WINDOW,
  MIN_ALTITUDE,
  SORT_KEYS,
  type Filters,
  type SortDirection,
  type SortKey,
} from './conditions';

export type ViewState = Filters & {
  // the days of the new snow
  window: number;
  // the altitude of the depth and of the new snow
  altitude: number;
  sort: SortKey;
  direction: SortDirection;
  grouped: boolean;
};

type Query = Record<string, unknown>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function integer(value: unknown, min: number, max: number): number | null {
  const number = /^\d+$/.test(text(value)) ? Number(value) : NaN;
  return number >= min && number <= max ? number : null;
}

export function isAltitude(value: unknown): value is number {
  return typeof value === 'number' && value >= MIN_ALTITUDE && value <= MAX_ALTITUDE && value % ALTITUDE_STEP === 0;
}

/** The state of a query; what it does not say, or says wrong, is the default: for the altitude, the remembered one */
export function stateFromQuery(query: Query, rememberedAltitude?: number): ViewState {
  const altitude = Number(query.alt);
  const sorted = text(query.sort).replace(/^-/, '');
  const known = (SORT_KEYS as readonly string[]).includes(sorted);
  const sort = known ? (sorted as SortKey) : 'name';
  return {
    text: text(query.q),
    country: /^[A-Z]{2}$/.test(text(query.c)) ? text(query.c) : '',
    maxDanger: integer(query.danger, 1, 5),
    minSnow: integer(query.snow, 1, 1000),
    maxKm: integer(query.km, 1, 10000),
    window: integer(query.days, 1, MAX_WINDOW) ?? DEFAULT_WINDOW,
    altitude: isAltitude(altitude) ? altitude : (rememberedAltitude ?? DEFAULT_ALTITUDE),
    sort,
    direction: known && text(query.sort).startsWith('-') ? 'desc' : 'asc',
    grouped: query.group !== '0',
  };
}

/**
 * The query of a state, without the defaults. `chosenAltitude`: the altitude was chosen (here or in a link), so it is
 * written even when it is the default one, which the browser of someone else may have changed
 */
export function queryFromState(state: ViewState, chosenAltitude = false): Record<string, string> {
  const query: Record<string, string> = {};
  if (state.text) query.q = state.text;
  if (state.country) query.c = state.country;
  if (state.maxDanger !== null) query.danger = String(state.maxDanger);
  if (state.minSnow !== null) query.snow = String(state.minSnow);
  if (state.maxKm !== null) query.km = String(state.maxKm);
  if (state.window !== DEFAULT_WINDOW) query.days = String(state.window);
  if (chosenAltitude || state.altitude !== DEFAULT_ALTITUDE) query.alt = String(state.altitude);
  if (state.sort !== 'name' || state.direction !== 'asc') {
    query.sort = (state.direction === 'desc' ? '-' : '') + state.sort;
  }
  if (!state.grouped) query.group = '0';
  return query;
}

/** The state once a column is clicked: its first direction, then the other one */
export function sortedBy(state: ViewState, key: SortKey): ViewState {
  const direction =
    state.sort !== key ? FIRST_DIRECTION[key] : state.direction === 'asc' ? ('desc' as const) : ('asc' as const);
  return { ...state, sort: key, direction };
}
