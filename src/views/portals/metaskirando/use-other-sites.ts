// The "Other sites" of the page of a waypoint or a route (other-sites.ts): the partner outings linked to the waypoint
// or following the partner routes that match the route, and the partner routes of the waypoint, for the boxes of the
// page. Each box asks only what it shows: nothing elsewhere, and nothing when the API fails or predates them (the
// boxes are those of before).
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue';

import partnerOutingsService, {
  type PartnerOuting,
  type PartnerOutingsQuery,
  type PartnerRoute,
  type PartnerRoutesQuery,
} from '@/js/apis/partner-outings-service';
import { useViewMode } from '@/js/composables/view-mode';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import {
  isBadRequest,
  mainWaypoint,
  otherSiteOutings,
  outingsQuery,
  routeOutings,
  routesQuery,
  similarTopos,
  similarToposQuery,
} from '@/views/portals/metaskirando/other-sites';

// the latest answer of a query, the one before aborted and forgotten
function useLatest<Query, Item>(
  query: Ref<Query | null>,
  fetch: (query: Query, signal: AbortSignal) => Promise<Item[]>
) {
  const items = ref<Item[]>([]) as Ref<Item[]>;
  let controller: AbortController | null = null;

  async function load() {
    controller?.abort();
    controller = null;
    items.value = [];
    if (!query.value) {
      return;
    }
    const current = (controller = new AbortController());
    try {
      const answer = await fetch(query.value, current.signal);
      if (current === controller) {
        items.value = answer;
      }
    } catch {
      // nothing from the other sites: the box is the same as before
    }
  }

  watch(() => JSON.stringify(query.value), load, { immediate: true });
  onBeforeUnmount(() => {
    controller?.abort();
    controller = null;
  });

  return items;
}

// what a box asks for the outings: those of a waypoint, or those of a route, which the API has no filter for: its
// partner routes (the ones matching it), then the outings of their waypoint that follow them
type OutingsRequest = { waypoint: PartnerOutingsQuery } | { route: PartnerRoutesQuery; lang?: string };

async function fetchOutings(query: PartnerOutingsQuery, signal: AbortSignal): Promise<PartnerOuting[]> {
  try {
    return (await partnerOutingsService.getAll(query, signal)).items ?? [];
  } catch (error) {
    if (!isBadRequest(error)) {
      throw error;
    }
    // a source this UI lists but the API does not know: ask them all, the c2c outings are dropped by the caller
    return (await partnerOutingsService.getAll({ ...query, sources: undefined }, signal)).items ?? [];
  }
}

async function fetchRequest(request: OutingsRequest, signal: AbortSignal): Promise<PartnerOuting[]> {
  if ('waypoint' in request) {
    return fetchOutings(request.waypoint, signal);
  }
  const routes = (await partnerOutingsService.getRoutes(request.route, signal)).items ?? [];
  const waypoint = mainWaypoint(routes);
  if (waypoint === null) {
    return [];
  }
  return routeOutings(await fetchOutings(outingsQuery(waypoint, request.lang), signal), routes);
}

/**
 * What the boxes of a page show of the other sites: the partner outings linked to a waypoint, or the ones that follow
 * the partner routes matching a route (`outings`), and for a waypoint its partner routes (`routes`). None for another
 * document, and outside of the normal view (edit preview, version, printing).
 */
export function useOtherSites(
  document: Ref<C2cDocument>,
  lang: () => string | undefined,
  want: () => { outings?: boolean; routes?: boolean }
) {
  const { isNormalView } = useViewMode();
  const wanted = computed(() => isNormalView.value && document.value.document_id !== undefined);

  const outingsRequest = computed<OutingsRequest | null>(() => {
    if (!wanted.value || !want().outings) {
      return null;
    }
    if (document.value.type === 'w') {
      return { waypoint: outingsQuery(document.value.document_id!, lang()) };
    }
    const route = routesQuery(document.value, lang());
    return route && document.value.type === 'r' ? { route, lang: route.pl } : null;
  });
  const routesRequest = computed(() => (wanted.value && want().routes ? routesQuery(document.value, lang()) : null));

  const outingsAnswer = useLatest<OutingsRequest, PartnerOuting>(outingsRequest, fetchRequest);
  const routesAnswer = useLatest<NonNullable<typeof routesRequest.value>, PartnerRoute>(
    routesRequest,
    async (query, signal) => (await partnerOutingsService.getRoutes(query, signal)).items ?? []
  );

  return {
    outings: computed(() => otherSiteOutings(outingsAnswer.value)),
    routes: routesAnswer,
  };
}

/**
 * The topos of the partner sites matching the route of a page, asked to the API when it is shown (nothing is saved in
 * the document). None for another document, when the API fails, and outside of the normal view (edit preview, version,
 * printing).
 */
export function useSimilarTopos(document: Ref<C2cDocument | null | undefined>) {
  const { isNormalView } = useViewMode();
  const query = computed(() => (isNormalView.value && document.value ? similarToposQuery(document.value) : null));
  const routes = useLatest<PartnerRoutesQuery, PartnerRoute>(
    query,
    async (asked, signal) => (await partnerOutingsService.getRoutes(asked, signal)).items ?? []
  );
  return computed(() => similarTopos(routes.value));
}
