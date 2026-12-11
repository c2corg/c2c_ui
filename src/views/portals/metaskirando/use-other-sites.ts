// The "Other sites" of the page of a waypoint or a route (other-sites.ts): the partner outings linked to the waypoint
// and the partner routes of the waypoint or the route, for the boxes of the page. Each box asks only what it shows, so
// a page makes one GET /partner-outings?w= for its outings box and one GET /partner-routes for each box of routes:
// nothing elsewhere, and nothing when the API fails or predates them (the boxes are those of before).
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue';

import partnerOutingsService, { type PartnerOuting, type PartnerRoute } from '@/js/apis/partner-outings-service';
import { useViewMode } from '@/js/composables/view-mode';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { isBadRequest, otherSiteOutings, outingsQuery, routesQuery } from '@/views/portals/metaskirando/other-sites';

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

/**
 * What the boxes of a page show of the other sites: for a waypoint the partner outings linked to it and its partner
 * routes (`outings`, `routes`: the ones the box asks); for a route its partner routes, the ones matching it. None for
 * another document, and outside of the normal view (edit preview, version, printing).
 */
export function useOtherSites(
  document: Ref<C2cDocument>,
  lang: () => string | undefined,
  want: () => { outings?: boolean; routes?: boolean }
) {
  const { isNormalView } = useViewMode();
  const isWaypoint = computed(() => document.value.type === 'w');
  const wanted = computed(() => isNormalView.value && document.value.document_id !== undefined);

  const outingsRequest = computed(() =>
    wanted.value && want().outings && isWaypoint.value ? outingsQuery(document.value.document_id!, lang()) : null
  );
  const routesRequest = computed(() => (wanted.value && want().routes ? routesQuery(document.value, lang()) : null));

  const outingsAnswer = useLatest<ReturnType<typeof outingsQuery>, PartnerOuting>(
    outingsRequest,
    async (query, signal) => {
      try {
        return (await partnerOutingsService.getAll(query, signal)).items ?? [];
      } catch (error) {
        if (!isBadRequest(error)) {
          throw error;
        }
        // a source this UI lists but the API does not know: ask them all, the c2c outings are dropped here
        return (await partnerOutingsService.getAll({ ...query, sources: undefined }, signal)).items ?? [];
      }
    }
  );
  const routesAnswer = useLatest<NonNullable<typeof routesRequest.value>, PartnerRoute>(
    routesRequest,
    async (query, signal) => (await partnerOutingsService.getRoutes(query, signal)).items ?? []
  );

  return {
    outings: computed(() => otherSiteOutings(outingsAnswer.value)),
    routes: routesAnswer,
  };
}
