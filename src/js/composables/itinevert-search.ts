import { computed, ref, shallowRef } from 'vue';

import {
  getCheck,
  getReachable,
  ITINEVERT_POSITION_QUERY_KEY,
  ITINEVERT_QUERY_KEY,
  parsePositionValue,
  parseQueryValue,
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
let pending: { key: string; promise: Promise<ReachableAnswer | null> } | null = null;

/** Whether the form of the search is unfolded: shared by its button (in the filters) and the form (below them) */
const panelOpen = ref(false);

/** The checks of the routes of the search, by route: loading, answered or failed */
export type RouteCheck = { loading: boolean; answer: CheckAnswer | null; failed: boolean };
const checks = ref<Record<number, RouteCheck>>({});

const routes = computed(() => new Map((current.value?.routes ?? []).map((access) => [access.id, access])));

/**
 * Compute (or read from the cache of the API) the search of the `itv` parameter of a query, before the listing reads
 * it: the listing of a search not computed answers an error. Resolves with null when the query has no search.
 */
export function ensureItinevertSearch(query: Record<string, unknown>): Promise<ReachableAnswer | null> {
  const search = parseQueryValue(query[ITINEVERT_QUERY_KEY]);
  // the checks are those of another address
  const newPosition = parsePositionValue(query[ITINEVERT_POSITION_QUERY_KEY]);
  if ((newPosition && toPositionValue(newPosition)) !== (position && toPositionValue(position))) {
    checks.value = {};
  }
  position = newPosition;
  if (!search) {
    current.value = null;
    return Promise.resolve(null);
  }
  const key = toQueryValue(search);
  if (current.value && toQueryValue(current.value) === key) {
    return Promise.resolve(current.value);
  }
  if (pending?.key === key) {
    return pending.promise;
  }
  const promise = getReachable(search)
    .then(({ data }) => {
      current.value = data;
      // the checks are those of another search
      checks.value = {};
      return data;
    })
    .finally(() => {
      if (pending?.promise === promise) {
        pending = null;
      }
    });
  pending = { key, promise };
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
  checks.value[access.id] = { loading: true, answer: null, failed: false };
  try {
    const { data } = await getCheck(search.date, from, access.arrival_waypoint_id, access.departure_waypoint_id);
    checks.value[access.id] = { loading: false, answer: data, failed: false };
  } catch {
    checks.value[access.id] = { loading: false, answer: null, failed: true };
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
    /** The access of a route in the search, undefined when it is not reachable or there is no search */
    routeAccess: (id: number | undefined): RouteAccess | undefined =>
      id === undefined ? undefined : routes.value.get(id),
  };
}
