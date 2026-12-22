<template>
  <div class="box no-print" v-if="source.length || !hideButtons">
    <h2 class="title is-2">
      <span>{{ $gettext('Associated routes') }}</span>
    </h2>
    <search-results v-if="disableActivitySplit" :results="resultsOf(source)">
      <div
        v-for="route of source"
        :key="route.document_id"
        :class="{ 'with-other-sites': partnerRoutesOf(route).length }"
      >
        <pretty-route-link :route="route" hide-area />
        <partner-route-badge v-for="partner of partnerRoutesOf(route)" :key="partner.id" :route="partner" />
      </div>
    </search-results>
    <template v-else>
      <div v-for="activity of Object.keys(routes)" :key="activity">
        <accordion-item>
          <template #title>
            <h3 class="title is-3">
              <icon-activity :activity="activity" />
              {{ $filters.uppercaseFirstLetter($gettext(activity, 'activities')) }}
            </h3>
          </template>
          <template #content>
            <search-results :results="resultsOf(routes[activity], activity)">
              <div
                v-for="(route, i) of routes[activity]"
                :key="i"
                :class="{ 'with-other-sites': partnerRoutesOf(route).length }"
              >
                <pretty-route-link :route="route" hide-activities hide-area />
                <partner-route-badge v-for="partner of partnerRoutesOf(route)" :key="partner.id" :route="partner" />
              </div>
            </search-results>
          </template>
        </accordion-item>
      </div>
    </template>
    <!-- the partner routes that match none of the routes above -->
    <div v-if="shownOtherRoutes.length" class="other-sites" data-test="other-sites-routes">
      <p class="other-sites-title has-text-grey">{{ $gettext('Other sites') }}</p>
      <partner-route-line v-for="partner of shownOtherRoutes" :key="partner.id" :route="partner" />
      <button
        v-if="partnerRoutesBySite.others.length > OTHER_SITES_ROWS"
        type="button"
        class="button is-small is-text"
        :aria-expanded="showAllOtherRoutes"
        data-test="other-sites-more"
        @click="showAllOtherRoutes = !showAllOtherRoutes"
      >
        {{
          showAllOtherRoutes
            ? $gettext('Show fewer')
            : $ngettext(
                'Show %{n} more route',
                'Show %{n} more routes',
                partnerRoutesBySite.others.length - OTHER_SITES_ROWS
              )
        }}
      </button>
    </div>
    <div v-if="!hideButtons" class="add-section">
      <router-link :to="{ name: 'routes', query: query }" class="button is-primary" v-if="source.length">
        <span v-translate>Filter results</span>&nbsp;<span class="badge">{{ totalRoutes }}</span>
      </router-link>
      <add-link document-type="route" :query="query" class="button is-primary" />
      <print-button v-if="source.length" document-type="route" :query="query" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useRoute } from 'vue-router';

import SearchResults from '@/components/SearchResults.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import config from '@/js/config';
import { documentProperty } from '@/js/properties';
import { completeResults } from '@/js/search-context';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import PrintButton from '@/views/documents/utils/PrintButton.vue';
import PartnerRouteBadge from '@/views/portals/metaskirando/PartnerRouteBadge.vue';
import PartnerRouteLine from '@/views/portals/metaskirando/PartnerRouteLine.vue';
import { OTHER_SITES_ROWS, routesBySite } from '@/views/portals/metaskirando/other-sites';
import { useOtherSites } from '@/views/portals/metaskirando/use-other-sites';

const props = defineProps({
  ...documentProperty,
  hideButtons: {
    type: Boolean,
    default: false,
  },

  disableActivitySplit: {
    type: Boolean,
    default: false,
  },
});

const pageRoute = useRoute();
const { $documentUtils, $language, $ngettext } = useGlobalProperties();

// the routes of a waypoint (all of them, as a page with its total), or the routes associated to a document
const associations = computed(
  () =>
    props.document.associations as {
      routes?: C2cDocument[];
      all_routes?: { documents: C2cDocument[]; total: number };
    }
);

const query = computed(() => ({ [props.document.type!]: props.document.document_id }));

const source = computed(() => {
  let routes = (associations.value.routes || associations.value.all_routes!.documents)
    .map((route): C2cDocument & { title: string } => ({
      ...route,
      title: $documentUtils.getDocumentTitle(route, pageRoute.params.lang as string),
    }))
    .sort((r1, r2) => r1.title.localeCompare(r2.title));
  if (props.document.type === 'w' && props.document?.waypoint_type !== 'climbing_outdoor') {
    // filter out crags for non climbing sites waypoints
    routes = routes.filter((route) => route?.climbing_outdoor_type !== 'single');
  }
  return routes;
});

const routes = computed(() => {
  const result: Record<string, C2cDocument[]> = {};

  for (const route of source.value) {
    for (const activity of route.activities as string[]) {
      if (!result[activity]) {
        result[activity] = [];
      }

      result[activity].push(route);
    }
  }

  return result;
});

// what the page of a route opened from the box goes through: the routes of the box, in its order (by title, which no
// search of the API gives), of the activity it was opened from. Only the routes of a waypoint have a search
function resultsOf(routes: C2cDocument[], activity?: string) {
  const search = activity ? { ...query.value, act: activity } : query.value;
  return completeResults('route', routes, props.document.type === 'w' ? search : null);
}

// the same routes on other sites, for a waypoint: next to the route of c2c each matches, or in a group of their own
const { routes: partnerRoutes } = useOtherSites(
  toRef(props, 'document'),
  () => $language?.current,
  () => ({ routes: props.document.type === 'w' })
);
const partnerRoutesBySite = computed(() =>
  routesBySite(
    partnerRoutes.value,
    source.value.map((route) => route.document_id!)
  )
);
// the badge of a match is shown where the backend menu is, not on production; a matched partner route is not listed
// under the routes in any case
const showBadges = config.isBackendSelectable;
const partnerRoutesOf = (route: C2cDocument) =>
  showBadges ? (partnerRoutesBySite.value.matched.get(route.document_id!) ?? []) : [];

const showAllOtherRoutes = ref(false);
const shownOtherRoutes = computed(() =>
  showAllOtherRoutes.value
    ? partnerRoutesBySite.value.others
    : partnerRoutesBySite.value.others.slice(0, OTHER_SITES_ROWS)
);

const totalRoutes = computed(() => associations.value.all_routes?.total || associations.value.routes?.length);
</script>

<style scoped>
h3 {
  margin-top: 1.5rem !important;
  margin-bottom: 0.5rem !important;
}

.add-section {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-top: 1.5rem;
}

.with-other-sites {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 0.5rem;
}

.other-sites {
  margin-top: 1.5rem;
}

.other-sites-title {
  font-size: 0.875rem;
  margin-bottom: 0.25rem;
}

.other-sites .button {
  margin-top: 0.5rem;
}

.badge {
  color: var(--c2c-primary-text);
  background-color: var(--app-surface);
  border-radius: 1em;
  padding: 0 0.35em;
}
</style>
