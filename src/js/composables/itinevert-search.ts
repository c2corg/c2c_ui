import { computed, type InjectionKey, ref, shallowRef } from 'vue';

import {
  getCheck,
  getReachable,
  ITINEVERT_POSITION_QUERY_KEY,
  ITINEVERT_QUERY_KEY,
  parsePositionValue,
  parseQueryValue,
  searchOf,
  toPositionValue,
  toQueryValue,
  type CheckAnswer,
  type Position,
  type ReachableAnswer,
  type RouteAccess,
} from '@/js/itinevert-search';

/** The search of the url, shared by the listing, its form and the cards */
const current = shallowRef<ReachableAnswer | null>(null);
/** The address of the search (`itvp` of the url), the checks are made from it */
let position: Position | null = null;
/** The search being computed, with the address to commit when it succeeds (the pair is changed together) */
let pending: { key: string; promise: Promise<ReachableAnswer | null>; position: Position | null } | null = null;
/** Changed when the search changes or is removed: the answer of an obsolete search is not committed */
let searchGeneration = 0;
/** Changed when the checks are cleared: the answer of a check asked before is not committed */
let checksGeneration = 0;

/** Whether the form of the search is unfolded: shared by its button (in the filters) and the form (below them) */
const panelOpen = ref(false);

/**
 * Whether the route cards below offer to check their times: not where the user entered neither an address nor a date
 * (the ideas of a town page, searched from its hubs on a Saturday chosen for them).
 */
export const ITINEVERT_CHECKABLE: InjectionKey<boolean> = Symbol('itinevert-checkable');

export type RouteCheck = { loading: boolean; answer: CheckAnswer | null; failed: boolean };
/** The checks of the routes of the search, by route: loading, answered or failed */
const checks = ref<Record<number, RouteCheck>>({});
/** The route whose checked journey the map of the listing shows: the last one checked, or the one asked */
const shownRoute = ref<number | null>(null);
/** Changed when a journey is asked to be seen on the map: the listing shows its map (a phone) and fits it */
const mapRequest = ref(0);

function resetChecks() {
  checksGeneration += 1;
  checks.value = {};
  shownRoute.value = null;
}

function setPosition(newPosition: Position | null) {
  // the checks are those of another address
  if ((newPosition && toPositionValue(newPosition)) !== (position && toPositionValue(position))) {
    resetChecks();
  }
  position = newPosition;
}

/** Forget the search of the url: the cards no longer show times of a search left, nor an answer still awaited */
export function resetItinevertSearch() {
  searchGeneration += 1;
  pending = null;
  current.value = null;
  position = null;
  resetChecks();
}

const routes = computed(() => new Map((current.value?.routes ?? []).map((access) => [access.id, access])));

/**
 * Compute (or read from the cache of the API) the search of the `itv` parameter of a query, before the listing reads
 * it: the listing of a search not computed answers an error. Resolves with null when the query has no search.
 */
export function ensureItinevertSearch(query: Record<string, unknown>): Promise<ReachableAnswer | null> {
  const search = parseQueryValue(query[ITINEVERT_QUERY_KEY]);
  const newPosition = parsePositionValue(query[ITINEVERT_POSITION_QUERY_KEY]);
  if (!search) {
    resetItinevertSearch();
    setPosition(newPosition);
    return Promise.resolve(null);
  }
  const key = toQueryValue(search);
  if (current.value && toQueryValue(searchOf(current.value)) === key) {
    // back to the search shown: a search asked meanwhile is obsolete
    searchGeneration += 1;
    pending = null;
    setPosition(newPosition);
    return Promise.resolve(current.value);
  }
  if (pending?.key === key) {
    // the same search, from another address maybe: the last one is committed with it
    pending.position = newPosition;
    return pending.promise;
  }
  const generation = ++searchGeneration;
  const promise = getReachable(search)
    .then(({ data }) => {
      // the address stays the one of the search shown until this one succeeds, then both change together
      if (generation === searchGeneration) {
        // the answer does not tell a one-way search: kept with it
        current.value = search.oneWay ? { ...data, one_way: true } : data;
        // the checks are those of another search
        resetChecks();
        setPosition(pending?.promise === promise ? pending.position : newPosition);
      }
      return data;
    })
    .finally(() => {
      if (pending?.promise === promise) {
        pending = null;
      }
    });
  pending = { key, promise, position: newPosition };
  return promise;
}

/**
 * Check a route with the real timetables of the date of the search, from its address: the one of the url, else (an old
 * link) the position of the hub. Kept by route: a route checked is not asked again.
 */
async function checkRoute(access: RouteAccess) {
  const search = current.value;
  const checked = checks.value[access.id];
  if (!search || checked?.loading || checked?.answer) {
    return;
  }
  const from = position ?? { lon: search.origin_lon, lat: search.origin_lat };
  const generation = checksGeneration;
  checks.value[access.id] = { loading: true, answer: null, failed: false };
  try {
    // a one-way trip: the outbound alone
    const returnWaypoint = search.one_way ? null : access.departure_waypoint_id;
    const { data } = await getCheck(search.date, from, access.arrival_waypoint_id, returnWaypoint);
    // the search or its address changed meanwhile: the answer is not the one of the checks shown
    if (generation === checksGeneration) {
      checks.value[access.id] = { loading: false, answer: data, failed: false };
      // the journey found, on the map of the listing
      shownRoute.value = access.id;
    }
  } catch {
    if (generation === checksGeneration) {
      checks.value[access.id] = { loading: false, answer: null, failed: true };
    }
  }
}

/** Show the journey of a route checked on the map of the listing: its map shown (a phone), fitted to it */
function showJourneyOnMap(id: number) {
  if (checks.value[id]?.answer) {
    shownRoute.value = id;
    mapRequest.value += 1;
  }
}

export function useItinevertSearch() {
  return {
    /** The search of the url, null when there is none */
    search: current,
    panelOpen,
    /** The check of a route, undefined until it is asked */
    routeCheck: (id: number | undefined): RouteCheck | undefined => (id === undefined ? undefined : checks.value[id]),
    checkRoute,
    /** The check whose journey the map shows, null when none */
    shownCheck: computed(() => (shownRoute.value === null ? null : (checks.value[shownRoute.value]?.answer ?? null))),
    shownRoute: computed(() => shownRoute.value),
    showJourneyOnMap,
    mapRequest: computed(() => mapRequest.value),
    /** The access of a route in the search, undefined when it is not reachable or there is no search */
    routeAccess: (id: number | undefined): RouteAccess | undefined =>
      id === undefined ? undefined : routes.value.get(id),
  };
}
