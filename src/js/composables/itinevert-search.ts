import { computed, ref, shallowRef } from 'vue';

import {
  getReachable,
  ITINEVERT_QUERY_KEY,
  parseQueryValue,
  toQueryValue,
  type ReachableAnswer,
  type RouteAccess,
} from '@/js/itinevert-search';

/** The search of the url, shared by the listing, its form and the cards */
const current = shallowRef<ReachableAnswer | null>(null);
let pending: { key: string; promise: Promise<ReachableAnswer | null> } | null = null;

/** Whether the form of the search is unfolded: shared by its button (in the filters) and the form (below them) */
const panelOpen = ref(false);

const routes = computed(() => new Map((current.value?.routes ?? []).map((access) => [access.id, access])));

/**
 * Compute (or read from the cache of the API) the search of the `itv` parameter of a query, before the listing reads
 * it: the listing of a search not computed answers an error. Resolves with null when the query has no search.
 */
export function ensureItinevertSearch(query: Record<string, unknown>): Promise<ReachableAnswer | null> {
  const search = parseQueryValue(query[ITINEVERT_QUERY_KEY]);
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

export function useItinevertSearch() {
  return {
    /** The search of the url, null when there is none */
    search: current,
    panelOpen,
    /** The access of a route in the search, undefined when it is not reachable or there is no search */
    routeAccess: (id: number | undefined): RouteAccess | undefined =>
      id === undefined ? undefined : routes.value.get(id),
  };
}
